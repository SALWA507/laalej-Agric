<?php

namespace App\Http\Controllers;

use App\Models\Notification;
use App\Models\PriceRequest;
use App\Models\Product;
use App\Models\ProductVariant;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class PriceRequestController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'product_id' => ['nullable', 'integer', 'exists:products,id'],
            'product_variant_id' => [
                'nullable',
                'integer',
                'exists:product_variants,id',
                'required_with:product_id',
            ],
            'quantity' => ['required', 'integer', 'min:1', 'max:100000'],
            'customer_name' => ['nullable', 'string', 'max:255'],
            'company_name' => ['nullable', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'max:50'],
            'email' => ['nullable', 'email', 'max:255'],
            'region' => ['nullable', 'string', 'max:120'],
            'city' => ['nullable', 'string', 'max:120'],
            'address' => ['nullable', 'string', 'max:500'],
            'component_name' => [
                'nullable',
                'string',
                'max:255',
                'required_without:product_id',
            ],
            'machine_name' => ['nullable', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:5000'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'attachment' => [
                'nullable',
                'file',
                'mimes:jpg,jpeg,png,webp,pdf,doc,docx',
                'max:5120',
            ],
        ]);

        $product = null;
        $variant = null;
        $unitPrice = null;
        $subtotal = null;

        if ($validated['product_id'] ?? null) {
            if (! ($validated['product_variant_id'] ?? null)) {
                throw ValidationException::withMessages([
                    'product_variant_id' => ['Sélectionnez un type de pièce valide.'],
                ]);
            }

            $product = Product::where('id', $validated['product_id'])
                ->where('is_active', true)
                ->firstOrFail();

            $variant = ProductVariant::where('id', $validated['product_variant_id'])
                ->where('product_id', $product->id)
                ->where('is_active', true)
                ->firstOrFail();

            $quantity = (int) $validated['quantity'];

            $priceTier = $variant->priceTiers()
                ->where('min_quantity', '<=', $quantity)
                ->where(function (Builder $query) use ($quantity): void {
                    $query->whereNull('max_quantity')
                        ->orWhere('max_quantity', '>=', $quantity);
                })
                ->orderByDesc('min_quantity')
                ->first();

            if (! $priceTier) {
                throw ValidationException::withMessages([
                    'quantity' => ['Aucun tarif disponible pour cette quantité.'],
                ]);
            }

            $unitPrice = (float) $priceTier->unit_price;
            $subtotal = round($unitPrice * $quantity, 2);
        }

        $user = $request->user();

        $fullName = trim(($user->first_name ?? '').' '.($user->last_name ?? ''));

        $attachmentPath = $request->hasFile('attachment')
            ? $request->file('attachment')->store('price-requests', 'public')
            : null;

        $priceRequest = DB::transaction(function () use (
            $validated,
            $user,
            $product,
            $variant,
            $unitPrice,
            $subtotal,
            $fullName,
            $attachmentPath
        ): PriceRequest {
            $priceRequest = PriceRequest::create([
                'user_id' => $user->id,
                'product_id' => $product?->id,
                'product_variant_id' => $variant?->id,
                'quantity' => $validated['quantity'],
                'unit_price' => $unitPrice,
                'subtotal' => $subtotal,
                'status' => PriceRequest::STATUS_PENDING,
                'customer_name' => $validated['customer_name'] ?: ($fullName ?: $user->name),
                'company_name' => $validated['company_name'] ?: $user->company_name,
                'phone' => $validated['phone'] ?: $user->phone,
                'email' => $validated['email'] ?: $user->email,
                'region' => $validated['region'] ?: $user->city,
                'city' => $validated['city'] ?: $user->city,
                'address' => $validated['address'],
                'component_name' => $validated['component_name'] ?: $product?->name,
                'machine_name' => $validated['machine_name'] ?: $product?->name,
                'description' => $validated['description'] ?? $validated['notes'] ?? null,
                'notes' => $validated['notes'] ?? null,
                'attachment_path' => $attachmentPath,
            ]);

            Notification::createForPriceRequest($priceRequest);

            return $priceRequest;
        });

        return response()->json([
            'message' => 'Votre demande de devis a été envoyée avec succès.',
            'data' => $priceRequest->load([
                'product',
                'productVariant.priceTiers',
            ]),
        ], 201);
    }

    public function index(Request $request): JsonResponse
    {
        $perPage = min(max((int) $request->input('per_page', 10), 1), 100);

        $query = PriceRequest::query()
            ->where('user_id', $request->user()->id)
            ->with([
                'product',
                'productVariant',
            ]);

        if ($request->filled('status')) {
            $status = (string) $request->input('status');

            if (in_array($status, PriceRequest::STATUSES, true)) {
                $query->where('status', $status);
            }
        }

        if ($request->filled('search')) {
            $search = '%'.mb_strtolower(trim((string) $request->input('search'))).'%';

            $query->where(function (Builder $query) use ($search): void {
                $query->whereRaw('LOWER(request_number) LIKE ?', [$search])
                    ->orWhereRaw('LOWER(customer_name) LIKE ?', [$search])
                    ->orWhereRaw('LOWER(company_name) LIKE ?', [$search])
                    ->orWhereRaw('LOWER(component_name) LIKE ?', [$search])
                    ->orWhereRaw('LOWER(machine_name) LIKE ?', [$search])
                    ->orWhereHas('product', function (Builder $query) use ($search): void {
                        $query->whereRaw('LOWER(name) LIKE ?', [$search]);
                    });
            });
        }

        $requests = $query->latest()->paginate($perPage);

        return response()->json([
            'message' => 'Liste de vos demandes de devis.',
            'data' => $requests,
        ]);
    }

    public function show(Request $request, PriceRequest $priceRequest): JsonResponse
    {
        abort_unless($priceRequest->user_id === $request->user()->id, 403);

        return response()->json([
            'message' => 'Détails de votre demande de devis.',
            'data' => $priceRequest->load([
                'product',
                'productVariant.priceTiers',
            ]),
        ]);
    }

    public function respond(Request $request, PriceRequest $priceRequest): JsonResponse
    {
        abort_unless($priceRequest->user_id === $request->user()->id, 403);

        if ($priceRequest->status !== PriceRequest::STATUS_QUOTED) {
            throw ValidationException::withMessages([
                'response' => ['Aucune proposition de devis n’est en attente de réponse.'],
            ]);
        }

        $validated = $request->validate([
            'response' => ['required', Rule::in(PriceRequest::CLIENT_DECISIONS)],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $priceRequest->update([
            'status' => $validated['response'],
            'client_response_at' => now(),
            'client_response_notes' => $validated['notes'] ?? null,
        ]);

        return response()->json([
            'message' => $validated['response'] === PriceRequest::STATUS_ACCEPTED
                ? 'Vous avez accepté la proposition de devis.'
                : 'Vous avez refusé la proposition de devis.',
            'data' => $priceRequest->load([
                'product',
                'productVariant.priceTiers',
            ]),
        ]);
    }
}
