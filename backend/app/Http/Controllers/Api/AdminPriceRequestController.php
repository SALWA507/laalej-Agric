<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\PriceRequest;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AdminPriceRequestController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $perPage = min(max((int) $request->input('per_page', 15), 1), 100);

        $requests = $this->filteredQuery($request)
            ->with([
                'user:id,name,first_name,last_name,company_name,phone,city,email',
                'product',
                'productVariant',
            ])
            ->latest()
            ->paginate($perPage);

        $counts = PriceRequest::query()
            ->selectRaw('status, COUNT(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        return response()->json([
            'message' => 'Liste des demandes de devis.',
            'data' => $requests,
            'summary' => [
                'total' => (int) $counts->sum(),
                'pending' => (int) ($counts[PriceRequest::STATUS_PENDING] ?? 0),
                'processing' => (int) ($counts[PriceRequest::STATUS_PROCESSING] ?? 0),
                'quoted' => (int) ($counts[PriceRequest::STATUS_QUOTED] ?? 0),
                'accepted' => (int) ($counts[PriceRequest::STATUS_ACCEPTED] ?? 0),
                'rejected' => (int) ($counts[PriceRequest::STATUS_REJECTED] ?? 0),
                'expired' => (int) ($counts[PriceRequest::STATUS_EXPIRED] ?? 0),
            ],
        ]);
    }

    public function show(PriceRequest $priceRequest): JsonResponse
    {
        return response()->json([
            'message' => 'Détails de la demande de devis.',
            'data' => $priceRequest->load([
                'user:id,name,first_name,last_name,company_name,phone,city,email',
                'product',
                'productVariant.priceTiers',
            ]),
        ]);
    }

    public function reply(Request $request, PriceRequest $priceRequest): JsonResponse
    {
        $validated = $request->validate([
            'quoted_amount' => ['required', 'numeric', 'min:0', 'max:999999999.99'],
            'quote_number' => [
                'nullable',
                'string',
                'max:50',
                Rule::unique('price_requests', 'quote_number')->ignore($priceRequest->id),
            ],
            'advisor_name' => ['nullable', 'string', 'max:255'],
            'valid_until' => ['nullable', 'date', 'after_or_equal:today'],
            'quote_notes' => ['nullable', 'string', 'max:5000'],
            'delivery_time' => ['nullable', 'string', 'max:255'],
            'payment_terms' => ['nullable', 'string', 'max:255'],
            'admin_comment' => ['nullable', 'string', 'max:5000'],
            'send' => ['sometimes', 'boolean'],
        ]);

        $send = (bool) ($validated['send'] ?? false);

        $quoteNumber = $validated['quote_number'] ?? $this->nextQuoteNumber($priceRequest->id);

        $priceRequest->update([
            'quote_number' => $quoteNumber,
            'quoted_amount' => $validated['quoted_amount'],
            'advisor_name' => $validated['advisor_name'] ?: $request->user()->name,
            'valid_until' => $validated['valid_until'] ?? null,
            'quote_notes' => $validated['quote_notes'] ?? null,
            'delivery_time' => $validated['delivery_time'] ?? null,
            'payment_terms' => $validated['payment_terms'] ?? null,
            'admin_comment' => $validated['admin_comment'] ?? null,
            'quoted_at' => $send ? now() : null,
            'status' => $send ? PriceRequest::STATUS_QUOTED : PriceRequest::STATUS_PROCESSING,
            'client_response_at' => null,
            'client_response_notes' => null,
        ]);

        return response()->json([
            'message' => $send
                ? 'Le devis a été envoyé au client.'
                : 'La proposition de devis a été enregistrée.',
            'data' => $priceRequest->load([
                'user:id,name,first_name,last_name,company_name,phone,city,email',
                'product',
                'productVariant.priceTiers',
            ]),
        ]);
    }

    public function updateStatus(Request $request, PriceRequest $priceRequest): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['required', Rule::in(PriceRequest::STATUSES)],
        ]);

        if (
            $validated['status'] === PriceRequest::STATUS_QUOTED
            && $priceRequest->quoted_amount === null
        ) {
            throw ValidationException::withMessages([
                'status' => ['Créez une proposition de devis avant de marquer la demande comme envoyée.'],
            ]);
        }

        $priceRequest->update(['status' => $validated['status']]);

        return response()->json([
            'message' => 'Le statut de la demande a été mis à jour.',
            'data' => $priceRequest->load([
                'user:id,name,first_name,last_name,company_name,phone,city,email',
                'product',
                'productVariant',
            ]),
        ]);
    }

    public function export(Request $request): Response
    {
        $requests = $this->filteredQuery($request)
            ->with([
                'user:id,name,first_name,last_name,company_name,phone,city,email',
                'product',
                'productVariant',
            ])
            ->latest()
            ->get();

        $handle = fopen('php://temp', 'w+');

        fwrite($handle, "\xEF\xBB\xBF");

        fputcsv($handle, [
            'N° Demande',
            'N° Devis',
            'Agriculteur / Société',
            'Téléphone',
            'Email',
            'Région',
            'Composant recherché',
            'Machine / équipement',
            'Quantité',
            'Date demande',
            'Statut',
            'Montant proposé',
            'Date envoi',
            'Commentaire admin',
        ], ';');

        foreach ($requests as $priceRequest) {
            fputcsv($handle, [
                $this->csvValue($priceRequest->request_number ?: 'DEV-'.str_pad((string) $priceRequest->id, 3, '0', STR_PAD_LEFT)),
                $this->csvValue($priceRequest->quote_number),
                $this->csvValue($priceRequest->company_name ?: $priceRequest->customer_name ?: $priceRequest->user?->name),
                $this->csvValue($priceRequest->phone ?: $priceRequest->user?->phone),
                $this->csvValue($priceRequest->email ?: $priceRequest->user?->email),
                $this->csvValue($priceRequest->region ?: $priceRequest->city ?: $priceRequest->user?->city),
                $this->csvValue($priceRequest->component_name ?: $priceRequest->product?->name),
                $this->csvValue($priceRequest->machine_name),
                $this->csvValue($priceRequest->quantity),
                $this->csvValue($priceRequest->created_at?->format('d/m/Y H:i')),
                $this->csvValue($priceRequest->status),
                $this->csvValue($priceRequest->quoted_amount),
                $this->csvValue($priceRequest->quoted_at?->format('d/m/Y H:i')),
                $this->csvValue($priceRequest->admin_comment),
            ], ';');
        }

        rewind($handle);
        $contents = stream_get_contents($handle);
        fclose($handle);

        return response($contents, 200)
            ->header('Content-Type', 'text/csv; charset=UTF-8')
            ->header('Content-Disposition', 'attachment; filename="demandes-devis.csv"')
            ->header('Cache-Control', 'no-store, no-cache, must-revalidate');
    }

    private function filteredQuery(Request $request): Builder
    {
        $query = PriceRequest::query();

        if ($request->filled('status')) {
            $status = (string) $request->input('status');

            if (in_array($status, PriceRequest::STATUSES, true)) {
                $query->where('status', $status);
            }
        }

        if ($request->filled('region')) {
            $region = (string) $request->input('region');

            $query->where(function (Builder $query) use ($region): void {
                $query->where('region', $region)
                    ->orWhere('city', $region)
                    ->orWhereHas('user', function (Builder $query) use ($region): void {
                        $query->where('city', $region);
                    });
            });
        }

        if ($request->filled('search')) {
            $search = '%'.mb_strtolower(trim((string) $request->input('search'))).'%';

            $query->where(function (Builder $query) use ($search): void {
                $query->whereRaw('LOWER(request_number) LIKE ?', [$search])
                    ->orWhereRaw('LOWER(quote_number) LIKE ?', [$search])
                    ->orWhereRaw('LOWER(customer_name) LIKE ?', [$search])
                    ->orWhereRaw('LOWER(company_name) LIKE ?', [$search])
                    ->orWhereRaw('LOWER(phone) LIKE ?', [$search])
                    ->orWhereRaw('LOWER(component_name) LIKE ?', [$search])
                    ->orWhereRaw('LOWER(machine_name) LIKE ?', [$search])
                    ->orWhereHas('user', function (Builder $query) use ($search): void {
                        $query->whereRaw('LOWER(name) LIKE ?', [$search])
                            ->orWhereRaw('LOWER(company_name) LIKE ?', [$search]);
                    })
                    ->orWhereHas('product', function (Builder $query) use ($search): void {
                        $query->whereRaw('LOWER(name) LIKE ?', [$search]);
                    });
            });
        }

        return $query;
    }

    private function nextQuoteNumber(int $priceRequestId): string
    {
        $sequence = max(100 + $priceRequestId, 100);

        do {
            $number = 'QTE-'.str_pad((string) $sequence, 3, '0', STR_PAD_LEFT);
            $sequence++;
        } while (PriceRequest::where('quote_number', $number)->exists());

        return $number;
    }

    private function csvValue(mixed $value): string
    {
        if ($value === null) {
            return '';
        }

        $value = (string) $value;

        if (preg_match('/^[=+\-@]/', $value)) {
            return "'".$value;
        }

        return $value;
    }
}
