<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\PosSale;
use App\Models\Product;
use App\Models\StockMovement;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AdminPosSaleController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $perPage = min(max((int) $request->input('per_page', 15), 1), 100);

        $query = PosSale::query()->with([
            'cashier:id,name,first_name,last_name',
            'customer:id,name,company_name,phone',
            'items',
        ]);

        if ($request->filled('status') && in_array($request->input('status'), PosSale::STATUSES, true)) {
            $query->where('status', $request->input('status'));
        }

        if ($request->filled('payment_method') && in_array($request->input('payment_method'), PosSale::PAYMENT_METHODS, true)) {
            $query->where('payment_method', $request->input('payment_method'));
        }

        if ($request->filled('search')) {
            $search = '%'.mb_strtolower(trim((string) $request->input('search'))).'%';

            $query->where(function ($query) use ($search): void {
                $query->whereRaw('LOWER(sale_number) LIKE ?', [$search])
                    ->orWhereRaw('LOWER(customer_name) LIKE ?', [$search])
                    ->orWhereRaw('LOWER(customer_phone) LIKE ?', [$search])
                    ->orWhereHas('cashier', function ($query) use ($search): void {
                        $query->whereRaw('LOWER(name) LIKE ?', [$search]);
                    })
                    ->orWhereHas('customer', function ($query) use ($search): void {
                        $query->whereRaw('LOWER(name) LIKE ?', [$search])
                            ->orWhereRaw('LOWER(company_name) LIKE ?', [$search]);
                    });
            });
        }

        $sales = $query->latest()->paginate($perPage);

        $completedQuery = PosSale::query()->where('status', PosSale::STATUS_COMPLETED);
        $storeTodayStart = CarbonImmutable::today(config('app.store_timezone'))->utc();
        $storeTodayEnd = $storeTodayStart->addDay();

        $todayQuery = (clone $completedQuery)
            ->where('created_at', '>=', $storeTodayStart)
            ->where('created_at', '<', $storeTodayEnd);

        return response()->json([
            'message' => 'Liste des ventes au comptoir.',
            'data' => $sales,
            'summary' => [
                'today_count' => (int) $todayQuery->count(),
                'today_total' => (float) $todayQuery->sum('total'),
                'total_count' => (int) (clone $completedQuery)->count(),
                'total_revenue' => (float) (clone $completedQuery)->sum('total'),
                'low_stock_count' => (int) Product::query()
                    ->where('is_active', true)
                    ->where('stock', '<=', 10)
                    ->count(),
            ],
        ]);
    }

    public function customers(Request $request): JsonResponse
    {
        $query = User::query()
            ->where('role', 'client')
            ->select(['id', 'name', 'company_name', 'phone', 'email', 'city']);

        if ($request->filled('search')) {
            $search = '%'.mb_strtolower(trim((string) $request->input('search'))).'%';

            $query->where(function ($query) use ($search): void {
                $query->whereRaw('LOWER(name) LIKE ?', [$search])
                    ->orWhereRaw('LOWER(company_name) LIKE ?', [$search])
                    ->orWhereRaw('LOWER(phone) LIKE ?', [$search])
                    ->orWhereRaw('LOWER(email) LIKE ?', [$search]);
            });
        }

        return response()->json([
            'message' => 'Liste des clients existants.',
            'data' => $query->orderBy('name')->limit(50)->get(),
        ]);
    }

    public function show(PosSale $posSale): JsonResponse
    {
        return response()->json([
            'message' => 'Détails de la vente au comptoir.',
            'data' => $posSale->load([
                'cashier:id,name,first_name,last_name',
                'customer:id,name,company_name,phone',
                'items.product',
            ]),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'items' => ['required', 'array', 'min:1', 'max:50'],
            'items.*.product_id' => ['required', 'integer', 'exists:products,id'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:100000'],
            'customer_id' => ['nullable', 'integer', 'exists:users,id'],
            'customer_name' => ['nullable', 'string', 'max:255'],
            'customer_phone' => ['nullable', 'string', 'max:50'],
            'payment_method' => ['required', 'string', Rule::in(PosSale::PAYMENT_METHODS)],
            'notes' => ['nullable', 'string', 'max:2000'],
            'idempotency_key' => ['required', 'string', 'max:120'],
        ]);

        $existing = PosSale::query()
            ->where('idempotency_key', $validated['idempotency_key'])
            ->first();

        if ($existing) {
            $this->assertSameSaleOperation($existing, $validated);

            return $this->replayResponse($existing);
        }

        $customer = null;

        if (! empty($validated['customer_id'])) {
            $customer = User::findOrFail($validated['customer_id']);

            if ($customer->role !== 'client') {
                throw ValidationException::withMessages([
                    'customer_id' => ['Le client sélectionné n’est pas un compte client valide.'],
                ]);
            }
        }

        $lines = collect($validated['items'])
            ->groupBy('product_id')
            ->map(fn ($items, $productId): array => [
                'product_id' => (int) $productId,
                'quantity' => (int) $items->sum('quantity'),
            ])
            ->values();

        try {
            $sale = DB::transaction(function () use ($validated, $lines, $customer, $request): PosSale {
                $products = Product::query()
                    ->whereIn('id', $lines->pluck('product_id')->all())
                    ->lockForUpdate()
                    ->get()
                    ->keyBy('id');

                $defaultWarehouseId = StockMovement::defaultWarehouseId();
                $subtotal = 0;
                $preparedLines = [];

                foreach ($lines as $line) {
                    $product = $products->get($line['product_id']);

                    if (! $product || ! $product->is_active) {
                        throw ValidationException::withMessages([
                            'items' => ['Un produit sélectionné n’est plus disponible.'],
                        ]);
                    }

                    $availableStock = StockMovement::availableQuantity($product, $defaultWarehouseId);

                    if ($line['quantity'] > $availableStock) {
                        throw ValidationException::withMessages([
                            'items' => [
                                'Stock insuffisant pour '.$product->name.'. Quantité disponible : '.$availableStock.'.',
                            ],
                        ]);
                    }

                    $unitPrice = round((float) $product->price, 2);
                    $lineTotal = round($unitPrice * $line['quantity'], 2);

                    $subtotal += $lineTotal;
                    $preparedLines[] = [
                        'product_id' => $product->id,
                        'product_name' => $product->name,
                        'product_reference' => $product->reference,
                        'quantity' => $line['quantity'],
                        'unit_price' => $unitPrice,
                        'line_total' => $lineTotal,
                    ];
                }

                $subtotal = round($subtotal, 2);
                $taxAmount = round($subtotal * PosSale::TAX_RATE / 100, 2);
                $total = round($subtotal + $taxAmount, 2);

                $sale = PosSale::create([
                    'idempotency_key' => $validated['idempotency_key'],
                    'cashier_id' => $request->user()->id,
                    'customer_id' => $customer?->id,
                    'customer_type' => $customer
                        ? PosSale::CUSTOMER_TYPE_REGISTERED
                        : PosSale::CUSTOMER_TYPE_COUNTER,
                    'customer_name' => $customer
                        ? ($customer->company_name ?: $customer->name)
                        : ($validated['customer_name'] ?? null),
                    'customer_phone' => $customer
                        ? $customer->phone
                        : ($validated['customer_phone'] ?? null),
                    'subtotal' => $subtotal,
                    'tax_rate' => PosSale::TAX_RATE,
                    'tax_amount' => $taxAmount,
                    'total' => $total,
                    'payment_method' => $validated['payment_method'],
                    'payment_status' => 'paid',
                    'status' => PosSale::STATUS_COMPLETED,
                    'notes' => $validated['notes'] ?? null,
                ]);

                $movementIndex = 0;

                foreach ($preparedLines as $line) {
                    $sale->items()->create($line);

                    $movementKey = $movementIndex === 0
                        ? 'pos_sale:'.$sale->id
                        : 'pos_sale:'.$sale->id.':'.($movementIndex + 1);

                    try {
                        StockMovement::recordOut(Product::findOrFail($line['product_id']), $defaultWarehouseId, (int) $line['quantity'], [
                            'movement_type' => StockMovement::TYPE_POS_SALE,
                            'unit_price' => $line['unit_price'],
                            'user_id' => $request->user()->id,
                            'reference_type' => 'pos_sale',
                            'reference_id' => $sale->id,
                            'document_number' => $sale->sale_number,
                            'idempotency_key' => $movementKey,
                            'happened_at' => now(),
                        ]);
                    } catch (ValidationException) {
                        $availableStock = StockMovement::availableQuantity(
                            Product::findOrFail($line['product_id']),
                            $defaultWarehouseId
                        );

                        throw ValidationException::withMessages([
                            'items' => [
                                'Stock insuffisant pour '.$line['product_name'].'. Quantité disponible : '.$availableStock.'.',
                            ],
                        ]);
                    }

                    $movementIndex++;
                }

                return $sale;
            }, 3);
        } catch (QueryException $exception) {
            $existing = PosSale::query()
                ->where('idempotency_key', $validated['idempotency_key'])
                ->first();

            if ($existing) {
                $this->assertSameSaleOperation($existing, $validated);

                return $this->replayResponse($existing);
            }

            throw $exception;
        }

        return response()->json([
            'message' => 'La vente a été encaissée avec succès.',
            'data' => $sale->load([
                'cashier:id,name,first_name,last_name',
                'customer:id,name,company_name,phone',
                'items.product',
            ]),
            'replayed' => false,
        ], 201);
    }

    public function cancel(Request $request, PosSale $posSale): JsonResponse
    {
        $validated = $request->validate([
            'items' => ['sometimes', 'array', 'max:100'],
            'items.*.pos_sale_item_id' => ['required_with:items', 'integer', 'distinct', 'exists:pos_sale_items,id'],
            'items.*.quantity' => ['required_with:items', 'integer', 'min:1', 'max:100000'],
            'idempotency_key' => ['nullable', 'required_with:items', 'string', 'max:150'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $userId = $request->user()->id;

        [$cancelledSale, $wasCancelled, $hasNewReturn] = DB::transaction(function () use ($posSale, $validated, $userId): array {
            $lockedSale = PosSale::whereKey($posSale->id)
                ->lockForUpdate()
                ->firstOrFail();

            $wasCancelled = $lockedSale->status === PosSale::STATUS_CANCELLED;

            if (! $wasCancelled && $lockedSale->status !== PosSale::STATUS_COMPLETED) {
                throw ValidationException::withMessages([
                    'status' => ['Cette vente ne peut pas être annulée.'],
                ]);
            }

            $saleItems = $lockedSale->items()
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            $hasNewReturn = false;

            if (! empty($validated['items'])) {
                $hasNewReturn = $this->recordPosReturns(
                    $lockedSale,
                    $saleItems,
                    $validated['items'],
                    StockMovement::TYPE_POS_SALE_CANCELLATION,
                    'pos_sale_cancellation',
                    $validated['idempotency_key'],
                    $validated['notes'] ?? null,
                    $userId
                );
            }

            if (! $wasCancelled) {
                $lockedSale->update([
                    'status' => PosSale::STATUS_CANCELLED,
                ]);
            }

            return [$lockedSale, $wasCancelled, $hasNewReturn];
        }, 3);

        $message = match (true) {
            $wasCancelled && $hasNewReturn => 'La vente était déjà annulée. Les quantités retournées ont été remises en stock.',
            $wasCancelled => 'Cette vente est déjà annulée.',
            $hasNewReturn => 'La vente a été annulée. Les quantités retournées ont été remises en stock.',
            default => 'La vente a été annulée. Aucun stock n’a été restitué automatiquement.',
        };

        return response()->json([
            'message' => $message,
            'data' => $cancelledSale->fresh()->load([
                'cashier:id,name,first_name,last_name',
                'customer:id,name,company_name,phone',
                'items.product',
            ]),
            'replayed' => $wasCancelled && ! $hasNewReturn,
        ]);
    }

    public function returns(Request $request, PosSale $posSale): JsonResponse
    {
        $validated = $request->validate([
            'items' => ['required', 'array', 'min:1', 'max:100'],
            'items.*.pos_sale_item_id' => ['required', 'integer', 'distinct', 'exists:pos_sale_items,id'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:100000'],
            'idempotency_key' => ['required', 'string', 'max:150'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $userId = $request->user()->id;

        [$returnedSale, $replayed] = DB::transaction(function () use ($posSale, $validated, $userId): array {
            $lockedSale = PosSale::whereKey($posSale->id)
                ->lockForUpdate()
                ->firstOrFail();

            if ($lockedSale->status !== PosSale::STATUS_CANCELLED) {
                throw ValidationException::withMessages([
                    'status' => ['Annulez la vente avant d’enregistrer un retour physique.'],
                ]);
            }

            $saleItems = $lockedSale->items()
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            $hasNewReturn = $this->recordPosReturns(
                $lockedSale,
                $saleItems,
                $validated['items'],
                StockMovement::TYPE_POS_SALE_RETURN,
                'pos_sale_return',
                $validated['idempotency_key'],
                $validated['notes'] ?? null,
                $userId
            );

            return [$lockedSale, ! $hasNewReturn];
        }, 3);

        return response()->json([
            'message' => $replayed
                ? 'Ce retour physique a déjà été enregistré.'
                : 'Le retour physique a été enregistré et le stock a été mis à jour.',
            'data' => $returnedSale->fresh()->load([
                'cashier:id,name,first_name,last_name',
                'customer:id,name,company_name,phone',
                'items.product',
            ]),
            'replayed' => $replayed,
        ]);
    }

    private function recordPosReturns(
        PosSale $sale,
        Collection $saleItems,
        array $lines,
        string $movementType,
        string $keyPrefix,
        string $idempotencyKey,
        ?string $notes,
        int $userId
    ): bool {
        $warehouseId = StockMovement::defaultWarehouseId();
        $hasNewReturn = false;

        foreach ($lines as $line) {
            $item = $saleItems->get((int) $line['pos_sale_item_id']);

            if (! $item) {
                throw ValidationException::withMessages([
                    'items' => ['Une ligne de retour n’appartient pas à cette vente.'],
                ]);
            }

            $movementKey = $keyPrefix.':'.$sale->id.':'.$item->id.':'.$idempotencyKey;
            $existingMovement = StockMovement::query()
                ->where('idempotency_key', $movementKey)
                ->first();

            if ($existingMovement) {
                StockMovement::assertSameOperation($existingMovement, [
                    'product_id' => (int) $item->product_id,
                    'warehouse_id' => $warehouseId,
                    'location_id' => null,
                    'movement_type' => $movementType,
                    'direction' => StockMovement::DIRECTION_IN,
                    'quantity' => (int) $line['quantity'],
                    'notes' => $notes,
                ]);

                continue;
            }

            $quantity = (int) $line['quantity'];
            $remainingQuantity = (int) $item->quantity - (int) $item->returned_quantity;

            if ($quantity > $remainingQuantity) {
                throw ValidationException::withMessages([
                    'items' => [
                        'Quantité retournée supérieure au restant retournable pour '.$item->product_name.'. Restant : '.$remainingQuantity.'.',
                    ],
                ]);
            }

            $product = $item->product_id
                ? Product::find($item->product_id)
                : null;

            if (! $product) {
                throw ValidationException::withMessages([
                    'items' => ['Le produit de la ligne '.$item->product_name.' n’est plus disponible.'],
                ]);
            }

            StockMovement::recordIn($product, $warehouseId, $quantity, [
                'movement_type' => $movementType,
                'unit_price' => $item->unit_price,
                'user_id' => $userId,
                'reference_type' => 'pos_sale',
                'reference_id' => $sale->id,
                'document_number' => $sale->sale_number,
                'idempotency_key' => $movementKey,
                'notes' => $notes,
                'happened_at' => now(),
            ]);

            $item->increment('returned_quantity', $quantity);
            $hasNewReturn = true;
        }

        return $hasNewReturn;
    }

    private function assertSameSaleOperation(PosSale $sale, array $validated): void
    {
        $sale->loadMissing('items');

        $expected = [
            'customer_id' => isset($validated['customer_id']) ? (int) $validated['customer_id'] : null,
            'payment_method' => $validated['payment_method'],
            'notes' => $validated['notes'] ?? null,
        ];
        $actual = [
            'customer_id' => $sale->customer_id === null ? null : (int) $sale->customer_id,
            'payment_method' => $sale->payment_method,
            'notes' => $sale->notes,
        ];

        if ($expected['customer_id'] === null) {
            $expected['customer_name'] = $validated['customer_name'] ?? null;
            $expected['customer_phone'] = $validated['customer_phone'] ?? null;
            $actual['customer_name'] = $sale->customer_name;
            $actual['customer_phone'] = $sale->customer_phone;
        }

        $this->assertSameFields($actual, $expected);

        $requestedItems = collect($validated['items'])
            ->groupBy('product_id')
            ->map(fn ($items, $productId): array => [
                'product_id' => (int) $productId,
                'quantity' => (int) $items->sum('quantity'),
            ])
            ->sortBy('product_id')
            ->values();

        $existingItems = $sale->items
            ->map(fn ($item): array => [
                'product_id' => (int) $item->product_id,
                'quantity' => (int) $item->quantity,
            ])
            ->sortBy('product_id')
            ->values();

        if ($requestedItems->count() !== $existingItems->count()) {
            $this->throwIdempotencyMismatch();
        }

        foreach ($requestedItems->all() as $index => $item) {
            $existingItem = $existingItems[$index] ?? null;

            if (! is_array($existingItem)) {
                $this->throwIdempotencyMismatch();
            }

            $this->assertSameFields($existingItem, $item);
        }
    }

    private function assertSameFields(array $actual, array $expected): void
    {
        foreach ($expected as $field => $value) {
            if (! $this->sameIdempotentValue($actual[$field] ?? null, $value)) {
                $this->throwIdempotencyMismatch();
            }
        }
    }

    private function sameIdempotentValue(mixed $actual, mixed $expected): bool
    {
        $actualIsEmpty = $actual === null || $actual === '';
        $expectedIsEmpty = $expected === null || $expected === '';

        if ($actualIsEmpty || $expectedIsEmpty) {
            return $actualIsEmpty && $expectedIsEmpty;
        }

        if (is_numeric($actual) && is_numeric($expected)) {
            return abs((float) $actual - (float) $expected) < 0.00001;
        }

        return (string) $actual === (string) $expected;
    }

    private function throwIdempotencyMismatch(): never
    {
        throw ValidationException::withMessages([
            'idempotency_key' => ['Cette clé d’idempotence a déjà été utilisée pour une opération différente.'],
        ]);
    }

    private function replayResponse(PosSale $sale): JsonResponse
    {
        return response()->json([
            'message' => 'Cette vente a déjà été encaissée.',
            'data' => $sale->load([
                'cashier:id,name,first_name,last_name',
                'customer:id,name,company_name,phone',
                'items.product',
            ]),
            'replayed' => true,
        ]);
    }
}
