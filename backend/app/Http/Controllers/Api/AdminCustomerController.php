<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CrmActivity;
use App\Models\CrmOpportunity;
use App\Models\Order;
use App\Models\PriceRequest;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class AdminCustomerController extends Controller
{
    private function baseQuery()
    {
        return User::query()->where('role', '!=', 'admin');
    }

    private function retainedOrderStatuses(): array
    {
        return ['pending', 'processing', 'shipped', 'delivered'];
    }

    public function index(Request $request): JsonResponse
    {
        $query = $this->baseQuery();

        if ($request->filled('search')) {
            $s = trim((string) $request->input('search'));
            $query->where(function ($q) use ($s) {
                $q->where('name', 'like', "%{$s}%")
                    ->orWhere('first_name', 'like', "%{$s}%")
                    ->orWhere('last_name', 'like', "%{$s}%")
                    ->orWhere('company_name', 'like', "%{$s}%")
                    ->orWhere('phone', 'like', "%{$s}%")
                    ->orWhere('email', 'like', "%{$s}%")
                    ->orWhere('city', 'like', "%{$s}%")
                    ->orWhere('region', 'like', "%{$s}%");
            });
        }

        if ($request->filled('customer_type')) {
            $query->where('customer_type', $request->string('customer_type'));
        }
        if ($request->filled('city')) {
            $city = trim((string) $request->input('city'));
            $query->where(function ($q) use ($city) {
                $q->where('city', 'like', "%{$city}%")->orWhere('region', 'like', "%{$city}%");
            });
        }

        $retained = $this->retainedOrderStatuses();
        $query->withCount(['orders as orders_count' => function ($q) use ($retained) {
            $q->whereIn('status', $retained);
        }]);
        $query->withSum(['orders as total_spent' => function ($q) use ($retained) {
            $q->whereIn('status', $retained)->where('payment_status', '!=', 'refunded');
        }], 'total');

        // last contact subqueries
        $query->addSelect([
            'last_crm_activity_at' => CrmActivity::select('activity_date')
                ->whereColumn('customer_id', 'users.id')
                ->orderByDesc('activity_date')->orderByDesc('id')->limit(1),
            'last_order_at' => Order::select('created_at')
                ->whereColumn('user_id', 'users.id')
                ->whereIn('status', $retained)
                ->orderByDesc('created_at')->limit(1),
            'last_quote_at' => PriceRequest::select('created_at')
                ->whereColumn('user_id', 'users.id')
                ->orderByDesc('created_at')->limit(1),
        ]);

        if ($request->filled('has_orders')) {
            $val = $request->input('has_orders');
            if ($val === 'yes' || $val === '1') {
                $query->whereHas('orders', fn ($q) => $q->whereIn('status', $retained));
            } elseif ($val === 'no' || $val === '0') {
                $query->whereDoesntHave('orders', fn ($q) => $q->whereIn('status', $retained));
            }
        }

        $sort = (string) $request->input('sort', 'name');
        match ($sort) {
            'total_spent_desc' => $query->orderByDesc('total_spent')->orderBy('name'),
            'orders_desc' => $query->orderByDesc('orders_count')->orderBy('name'),
            'recent' => $query->orderByDesc('created_at'),
            default => $query->orderBy('company_name')->orderBy('name'),
        };

        $perPage = min(max((int) $request->input('per_page', 15), 1), 100);
        $paginator = $query->paginate($perPage);

        $paginator->getCollection()->transform(fn (User $u) => $this->listPayload($u));

        $cities = $this->baseQuery()
            ->where(function ($q) {
                $q->whereNotNull('city')->where('city', '!=', '')->orWhere(function ($q2) {
                    $q2->whereNotNull('region')->where('region', '!=', '');
                });
            })
            ->selectRaw("COALESCE(NULLIF(region,''), NULLIF(city,'')) as loc")
            ->distinct()->orderBy('loc')->pluck('loc')->filter()->values();

        return response()->json([
            'data' => $paginator,
            'filters' => [
                'cities' => $cities,
            ],
            'summary' => [
                'total' => $this->baseQuery()->count(),
                'with_orders' => $this->baseQuery()->whereHas('orders', fn ($q) => $q->whereIn('status', $retained))->count(),
                'without_orders' => $this->baseQuery()->whereDoesntHave('orders', fn ($q) => $q->whereIn('status', $retained))->count(),
            ],
        ]);
    }

    public function show(User $customer): JsonResponse
    {
        $this->ensureCustomer($customer);

        return response()->json(['data' => $this->detailPayload($customer)]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validateCustomer($request);
        $data['role'] = $data['role'] ?? 'client';
        if (empty($data['name'])) {
            $data['name'] = trim(($data['first_name'] ?? '').' '.($data['last_name'] ?? '')) ?: ($data['company_name'] ?? $data['email'] ?? 'Client');
        }
        if (! empty($data['password'])) {
            $data['password'] = $data['password'];
        } else {
            // no password set for CRM-created customer record; set a random unusable one
            $data['password'] = str()->random(32);
        }
        $customer = User::create($data);

        return response()->json(['message' => 'Client créé.', 'data' => $this->detailPayload($customer)], 201);
    }

    public function update(Request $request, User $customer): JsonResponse
    {
        $this->ensureCustomer($customer);
        $data = $this->validateCustomer($request, true, $customer->id);
        if (array_key_exists('password', $data) && empty($data['password'])) {
            unset($data['password']);
        }
        if (empty($data['name']) && (isset($data['first_name']) || isset($data['last_name']) || isset($data['company_name']))) {
            $first = $data['first_name'] ?? $customer->first_name;
            $last = $data['last_name'] ?? $customer->last_name;
            $data['name'] = trim(($first ?? '').' '.($last ?? '')) ?: ($data['company_name'] ?? $customer->company_name ?? $customer->name);
        }
        $customer->update($data);

        return response()->json(['message' => 'Client mis à jour.', 'data' => $this->detailPayload($customer->fresh())]);
    }

    public function destroy(User $customer): JsonResponse
    {
        $this->ensureCustomer($customer);
        if ($customer->orders()->exists() || $customer->priceRequests()->exists() || $customer->crmOpportunities()->exists()) {
            return response()->json(['message' => 'Suppression impossible: ce client possède des commandes, devis ou opportunités. Modifiez-le ou archivez-le plutôt.'], 422);
        }
        $customer->crmActivities()->delete();
        $customer->delete();

        return response()->json(['message' => 'Client supprimé.']);
    }

    public function fiche360(User $customer): JsonResponse
    {
        $this->ensureCustomer($customer);
        $retained = $this->retainedOrderStatuses();

        $orders = Order::query()
            ->where('user_id', $customer->id)
            ->with(['items.product:id,name'])
            ->orderByDesc('created_at')
            ->limit(50)
            ->get()
            ->map(fn (Order $o) => [
                'id' => $o->id,
                'order_number' => $o->order_number,
                'created_at' => $o->created_at?->toIso8601String(),
                'status' => $o->status,
                'payment_status' => $o->payment_status,
                'total' => (float) $o->total,
                'subtotal' => (float) $o->subtotal,
                'shipping_cost' => (float) $o->shipping_cost,
                'items_count' => $o->items->sum('quantity'),
                'items' => $o->items->map(fn ($it) => [
                    'id' => $it->id,
                    'product_name' => $it->product_name,
                    'product_reference' => $it->product_reference,
                    'quantity' => (int) $it->quantity,
                    'returned_quantity' => (int) ($it->returned_quantity ?? 0),
                    'unit_price' => (float) $it->unit_price,
                    'line_total' => (float) $it->line_total,
                ])->values(),
            ]);

        $quotes = PriceRequest::query()
            ->where('user_id', $customer->id)
            ->with(['product:id,name,reference'])
            ->orderByDesc('created_at')
            ->limit(20)
            ->get()
            ->map(fn (PriceRequest $q) => [
                'id' => $q->id,
                'request_number' => $q->request_number,
                'status' => $q->status,
                'quoted_amount' => $q->quoted_amount !== null ? (float) $q->quoted_amount : null,
                'created_at' => $q->created_at?->toIso8601String(),
                'quoted_at' => $q->quoted_at?->toIso8601String(),
                'valid_until' => $q->valid_until?->toDateString(),
                'product' => $q->product ? ['id' => $q->product->id, 'name' => $q->product->name, 'reference' => $q->product->reference] : null,
                'component_name' => $q->component_name,
            ]);

        $opportunities = CrmOpportunity::query()
            ->where('customer_id', $customer->id)
            ->with(['assignee:id,name,first_name,last_name'])
            ->orderByDesc('updated_at')
            ->limit(20)
            ->get()
            ->map(fn (CrmOpportunity $o) => [
                'id' => $o->id,
                'title' => $o->title,
                'stage' => $o->stage,
                'estimated_amount' => (float) $o->estimated_amount,
                'follow_up_date' => $o->follow_up_date?->toDateString(),
                'updated_at' => $o->updated_at?->toIso8601String(),
                'assignee' => $o->assignee ? $this->userLabel($o->assignee) : null,
            ]);

        $activities = CrmActivity::query()
            ->where('customer_id', $customer->id)
            ->with(['user:id,name,first_name,last_name'])
            ->orderByDesc('activity_date')->orderByDesc('id')
            ->limit(30)
            ->get()
            ->map(fn (CrmActivity $a) => [
                'id' => $a->id,
                'type' => $a->type,
                'description' => $a->description,
                'activity_date' => $a->activity_date?->toIso8601String(),
                'user' => $a->user ? $this->userLabel($a->user) : null,
            ]);

        $ordersAgg = Order::query()->where('user_id', $customer->id);
        $retainedAgg = (clone $ordersAgg)->whereIn('status', $retained);
        $ordersCount = (clone $retainedAgg)->count();
        $totalSpent = (float) ((clone $retainedAgg)->where('payment_status', '!=', 'refunded')->sum('total'));
        $amountPaid = (float) ((clone $retainedAgg)->where('payment_status', 'paid')->sum('total'));
        $amountDue = (float) ((clone $retainedAgg)->where('payment_status', 'pending')->sum('total'));
        $refunded = (float) ((clone $ordersAgg)->where('payment_status', 'refunded')->sum('total'));

        $creditLimit = $customer->credit_limit !== null ? (float) $customer->credit_limit : null;
        $creditUsed = $amountDue; // real unpaid retained orders
        $creditAvailable = $creditLimit !== null ? max(0, $creditLimit - $creditUsed) : null;

        $lastContact = $this->resolveLastContact($customer->id, $retained);

        return response()->json([
            'data' => [
                'customer' => $this->detailPayload($customer),
                'financial' => [
                    'orders_count' => $ordersCount,
                    'total_spent' => $totalSpent,
                    'amount_paid' => $amountPaid,
                    'amount_due' => $amountDue,
                    'refunded_amount' => $refunded,
                    'credit_limit' => $creditLimit,
                    'credit_used' => $creditUsed,
                    'credit_available' => $creditAvailable,
                    'currency' => 'DH',
                ],
                'last_contact' => $lastContact,
                'orders' => $orders,
                'quotes' => $quotes,
                'opportunities' => $opportunities,
                'activities' => $activities,
            ],
        ]);
    }

    public function export(Request $request)
    {
        // reuse index filters without pagination
        $request->merge(['per_page' => 1000]);
        $index = $this->index($request);
        $payload = $index->getData(true);
        $rows = $payload['data']['data'] ?? [];

        $header = ['Client / Exploitation', 'Typologie', 'Ville / Région', 'Téléphone', 'Email', 'Commandes', 'Total dépensé (DH)', 'Dernier contact'];
        $lines = array_map(function ($r) {
            return [
                $r['display_name'] ?? '',
                $r['customer_type_label'] ?? '',
                $r['location'] ?? '',
                $r['phone'] ?? '',
                $r['email'] ?? '',
                $r['orders_count'] ?? 0,
                $r['total_spent'] ?? 0,
                $r['last_contact_label'] ?? 'Aucun contact enregistré',
            ];
        }, $rows);

        $csv = implode("\n", array_map(fn ($row) => implode(';', array_map(fn ($v) => '"'.str_replace('"', '""', (string) $v).'"', $row)), array_merge([$header], $lines)));

        return response("\xEF\xBB\xBF".$csv, 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="clients-exploitations.csv"',
        ]);
    }

    private function validateCustomer(Request $request, bool $partial = false, ?int $ignoreId = null): array
    {
        $required = $partial ? 'sometimes' : 'nullable';

        return $request->validate([
            'first_name' => ['nullable', 'string', 'max:255'],
            'last_name' => ['nullable', 'string', 'max:255'],
            'name' => ['nullable', 'string', 'max:255'],
            'company_name' => ['nullable', 'string', 'max:255'],
            'customer_type' => ['nullable', 'string', 'max:40'],
            'phone' => ['nullable', 'string', 'max:30'],
            'email' => [$partial ? 'sometimes' : 'nullable', 'nullable', 'email', 'max:255', Rule::unique('users', 'email')->ignore($ignoreId)],
            'city' => ['nullable', 'string', 'max:255'],
            'region' => ['nullable', 'string', 'max:255'],
            'address' => ['nullable', 'string', 'max:500'],
            'tax_id' => ['nullable', 'string', 'max:100'],
            'credit_limit' => ['nullable', 'numeric', 'min:0'],
            'commercial_responsible_id' => ['nullable', 'integer', 'exists:users,id'],
            'role' => ['nullable', Rule::in(['client', 'admin'])],
            'password' => ['nullable', 'string', 'min:6'],
        ]);
    }

    private function ensureCustomer(User $user): void
    {
        if ($user->role === 'admin') {
            abort(404);
        }
    }

    private function listPayload(User $u): array
    {
        $last = $this->pickLastContact($u->last_crm_activity_at ?? null, $u->last_order_at ?? null, $u->last_quote_at ?? null);

        return [
            'id' => $u->id,
            'display_name' => $this->userLabel($u),
            'name' => $u->name,
            'first_name' => $u->first_name,
            'last_name' => $u->last_name,
            'company_name' => $u->company_name,
            'customer_type' => $u->customer_type,
            'customer_type_label' => $this->customerTypeLabel($u->customer_type),
            'city' => $u->city,
            'region' => $u->region,
            'location' => collect([$u->city, $u->region])->filter(fn ($v) => filled($v))->unique()->implode(' / ') ?: null,
            'phone' => $u->phone,
            'email' => $u->email,
            'orders_count' => (int) ($u->orders_count ?? 0),
            'total_spent' => (float) ($u->total_spent ?? 0),
            'last_contact_at' => $last,
            'last_contact_label' => $last ? Carbon::parse($last)->format('d/m/Y') : 'Aucun contact enregistré',
            'credit_limit' => $u->credit_limit !== null ? (float) $u->credit_limit : null,
        ];
    }

    private function detailPayload(User $u): array
    {
        $u->loadMissing('commercialResponsible:id,name,first_name,last_name');
        $payload = $this->listPayload($u);
        $payload['address'] = $u->address;
        $payload['tax_id'] = $u->tax_id;
        $payload['role'] = $u->role;
        $payload['created_at'] = $u->created_at?->toIso8601String();
        $payload['commercial_responsible'] = $u->commercialResponsible ? [
            'id' => $u->commercialResponsible->id,
            'name' => $this->userLabel($u->commercialResponsible),
        ] : null;

        return $payload;
    }

    private function resolveLastContact(int $userId, array $retained): ?string
    {
        $crm = CrmActivity::where('customer_id', $userId)->max('activity_date');
        $opp = CrmOpportunity::where('customer_id', $userId)->max('updated_at');
        $quote = PriceRequest::where('user_id', $userId)->max('created_at');
        $order = Order::where('user_id', $userId)->whereIn('status', $retained)->max('created_at');

        return $this->pickLastContact($crm, $order, $quote, $opp);
    }

    private function pickLastContact(...$dates): ?string
    {
        $best = null;
        foreach ($dates as $d) {
            if (! $d) {
                continue;
            }
            $ts = (string) $d;
            if ($best === null || $ts > $best) {
                $best = $ts;
            }
        }

        return $best;
    }

    private function userLabel(User $u): string
    {
        $full = trim(($u->first_name ?? '').' '.($u->last_name ?? ''));

        return $u->company_name ?: ($full !== '' ? $full : ($u->name ?: $u->email ?: 'Client #'.$u->id));
    }

    private function customerTypeLabel(?string $type): string
    {
        return match ($type) {
            'agriculteur', 'exploitation' => 'Exploitation agricole',
            'entreprise_agricole' => 'Entreprise agricole',
            'cooperative' => 'Coopérative',
            'atelier', 'garage' => 'Atelier / Garage',
            'grand_compte' => 'Grand compte',
            'societe' => 'Société',
            'distributeur' => 'Distributeur',
            'autre' => 'Autre',
            default => $type ? ucfirst(str_replace('_', ' ', $type)) : 'Non défini',
        };
    }
}
