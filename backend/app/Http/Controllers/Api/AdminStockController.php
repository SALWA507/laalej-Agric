<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Location;
use App\Models\Product;
use App\Models\StockAdjustment;
use App\Models\StockMovement;
use App\Models\Supplier;
use App\Models\SupplierReception;
use App\Models\Warehouse;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AdminStockController extends Controller
{
    private const LOW_STOCK_THRESHOLD = 10;

    private function supportsProductMinStock(): bool
    {
        return Product::hasMinStockColumn();
    }

    private function productLowStockThresholdSql(string $column = 'products.min_stock'): string
    {
        return $this->supportsProductMinStock()
            ? 'COALESCE('.$column.', '.self::LOW_STOCK_THRESHOLD.')'
            : (string) self::LOW_STOCK_THRESHOLD;
    }

    private function applyProductLowStockCondition(Builder $query): Builder
    {
        if ($this->supportsProductMinStock()) {
            return $query->whereColumn('stock', '<=', 'min_stock');
        }

        return $query->where('stock', '<=', self::LOW_STOCK_THRESHOLD);
    }

    private function minStockForProduct(Product $product): int
    {
        if ($this->supportsProductMinStock()) {
            return max(0, (int) ($product->min_stock ?? self::LOW_STOCK_THRESHOLD));
        }

        return self::LOW_STOCK_THRESHOLD;
    }

    public function overview(): JsonResponse
    {
        $timezone = (string) config('app.store_timezone');
        $today = Carbon::today($timezone);
        $monthStart = $today->copy()->startOfMonth()->utc();
        $chartStart = $today->copy()->subDays(29);

        $balanceAggregates = DB::table('stock_balances')
            ->join('products', 'products.id', '=', 'stock_balances.product_id')
            ->selectRaw(
                'COALESCE(SUM(stock_balances.quantity), 0) as total_units, '.
                'COALESCE(SUM(stock_balances.valued_quantity), 0) as valued_units, '.
                'COALESCE(SUM(CASE WHEN stock_balances.average_cost IS NOT NULL THEN stock_balances.valued_quantity * stock_balances.average_cost ELSE 0 END), 0) as purchase_value, '.
                'COALESCE(SUM(stock_balances.quantity * products.price), 0) as sale_value, '.
                'COALESCE(SUM(stock_balances.valued_quantity * products.price), 0) as valued_sale_value'
            )
            ->first();

        $purchaseValue = (float) ($balanceAggregates->purchase_value ?? 0);
        $saleValue = (float) ($balanceAggregates->sale_value ?? 0);
        $valuedSaleValue = (float) ($balanceAggregates->valued_sale_value ?? 0);
        $totalUnits = (int) ($balanceAggregates->total_units ?? 0);
        $valuedUnits = (int) ($balanceAggregates->valued_units ?? 0);
        $unvaluedUnits = max(0, $totalUnits - $valuedUnits);

        $lowStockCondition = $this->supportsProductMinStock()
            ? 'products.stock > 0 AND products.min_stock IS NOT NULL AND products.stock <= products.min_stock'
            : 'products.stock > 0 AND products.stock <= '.self::LOW_STOCK_THRESHOLD;

        $productAggregates = Product::query()
            ->selectRaw(
                'COUNT(*) as products_count, '.
                "COUNT(DISTINCT CASE WHEN reference IS NOT NULL AND reference != '' THEN reference END) as references_count, ".
                'COALESCE(SUM(CASE WHEN is_active = 1 AND ('.$lowStockCondition.') THEN 1 ELSE 0 END), 0) as low_stock_count, '.
                'COALESCE(SUM(CASE WHEN is_active = 1 AND stock <= 0 THEN 1 ELSE 0 END), 0) as out_of_stock_count'
            )
            ->first();

        $stats = [
            'purchase_value' => round($purchaseValue, 2),
            'sale_value' => round($saleValue, 2),
            'valued_sale_value' => round($valuedSaleValue, 2),
            'valued_units' => $valuedUnits,
            'unvalued_units' => $unvaluedUnits,
            'products_count' => (int) ($productAggregates->products_count ?? 0),
            'references_count' => (int) ($productAggregates->references_count ?? 0),
            'low_stock_count' => (int) ($productAggregates->low_stock_count ?? 0),
            'out_of_stock_count' => (int) ($productAggregates->out_of_stock_count ?? 0),
            'movements_this_month' => (int) StockMovement::query()
                ->where('happened_at', '>=', $monthStart)
                ->count(),
            'warehouse_count' => (int) Warehouse::query()->count(),
            'location_count' => (int) Location::query()->count(),
            'total_units' => $totalUnits,
        ];

        $warehouseTotals = DB::table('stock_balances')
            ->join('products', 'products.id', '=', 'stock_balances.product_id')
            ->selectRaw('stock_balances.warehouse_id as warehouse_id')
            ->selectRaw('COALESCE(SUM(stock_balances.valued_quantity * stock_balances.average_cost), 0) as purchase_value')
            ->selectRaw('COALESCE(SUM(stock_balances.quantity * products.price), 0) as sale_value')
            ->selectRaw('COALESCE(SUM(stock_balances.valued_quantity), 0) as valued_units')
            ->groupBy('stock_balances.warehouse_id')
            ->get()
            ->keyBy('warehouse_id');

        $warehouses = Warehouse::query()
            ->withCount('locations')
            ->withSum('balances', 'quantity')
            ->orderBy('name')
            ->get()
            ->map(function (Warehouse $warehouse) use ($warehouseTotals): array {
                $totals = $warehouseTotals->get($warehouse->id);
                $valuedUnits = (int) ($totals->valued_units ?? 0);

                return [
                    'id' => (int) $warehouse->id,
                    'name' => $warehouse->name,
                    'code' => $warehouse->code,
                    'is_default' => (bool) $warehouse->is_default,
                    'location_count' => (int) $warehouse->locations_count,
                    'total_units' => (int) ($warehouse->balances_sum_quantity ?? 0),
                    'valued_units' => $valuedUnits,
                    'purchase_value' => $valuedUnits > 0
                        ? round((float) ($totals->purchase_value ?? 0), 2)
                        : null,
                    'sale_value' => round((float) ($totals->sale_value ?? 0), 2),
                ];
            })
            ->all();

        $brands = Product::query()
            ->whereNotNull('brand')
            ->where('brand', '!=', '')
            ->distinct()
            ->orderBy('brand')
            ->pluck('brand')
            ->all();

        $lowStockQuery = $this->applyProductLowStockCondition(
            Product::query()->where('is_active', true)
        );

        $lowStock = $lowStockQuery
            ->orderByRaw('CASE WHEN stock <= 0 THEN 0 ELSE 1 END')
            ->orderBy('stock')
            ->orderBy('name')
            ->limit(5)
            ->get($this->supportsProductMinStock()
                ? ['id', 'name', 'reference', 'brand', 'stock', 'min_stock', 'image']
                : ['id', 'name', 'reference', 'brand', 'stock', 'image'])
            ->map(fn (Product $product): array => $this->alertRow($product))
            ->all();

        $recentMovements = StockMovement::query()
            ->with([
                'product:id,name,reference',
                'warehouse:id,name',
                'location:id,name',
                'user:id,name',
            ])
            ->orderByDesc('happened_at')
            ->orderByDesc('id')
            ->limit(5)
            ->get()
            ->map(fn (StockMovement $movement): array => [
                'id' => (int) $movement->id,
                'movement_type' => $movement->movement_type,
                'direction' => $movement->direction,
                'quantity' => (int) $movement->quantity,
                'document_number' => $movement->document_number,
                'happened_at' => $movement->happened_at?->toIso8601String(),
                'product' => $movement->product ? [
                    'id' => (int) $movement->product->id,
                    'name' => $movement->product->name,
                    'reference' => $movement->product->reference,
                ] : null,
                'warehouse' => $movement->warehouse ? [
                    'id' => (int) $movement->warehouse->id,
                    'name' => $movement->warehouse->name,
                ] : null,
                'location' => $movement->location ? [
                    'id' => (int) $movement->location->id,
                    'name' => $movement->location->name,
                ] : null,
                'user' => $movement->user ? [
                    'id' => (int) $movement->user->id,
                    'name' => $movement->user->name,
                ] : null,
            ])
            ->all();

        $chartRows = StockMovement::query()
            ->selectRaw(
                'DATE(happened_at) as chart_date, SUM(CASE WHEN direction = ? THEN quantity ELSE 0 END) as in_quantity, SUM(CASE WHEN direction = ? THEN quantity ELSE 0 END) as out_quantity',
                [StockMovement::DIRECTION_IN, StockMovement::DIRECTION_OUT]
            )
            ->whereNotNull('happened_at')
            ->where('happened_at', '>=', $chartStart->copy()->startOfDay()->utc())
            ->groupByRaw('DATE(happened_at)')
            ->get()
            ->keyBy('chart_date');

        $monthlyChart = [];
        $cursor = $chartStart->copy();

        while ($cursor->lte($today)) {
            $date = $cursor->toDateString();
            $row = $chartRows->get($date);

            $monthlyChart[] = [
                'date' => $date,
                'in_quantity' => (int) ($row->in_quantity ?? 0),
                'out_quantity' => (int) ($row->out_quantity ?? 0),
            ];

            $cursor->addDay();
        }

        return response()->json([
            'message' => 'Vue générale des stocks.',
            'data' => [
                'stats' => $stats,
                'warehouses' => $warehouses,
                'brands' => $brands,
                'low_stock' => $lowStock,
                'recent_movements' => $recentMovements,
                'monthly_chart' => $monthlyChart,
            ],
        ]);
    }

    public function products(Request $request): JsonResponse
    {
        $perPage = min(max((int) $request->input('per_page', 15), 1), 100);

        $paginator = $this->productQuery($request)
            ->orderBy('products.name')
            ->orderBy('stock_balances.warehouse_id')
            ->orderBy('stock_balances.location_id')
            ->paginate($perPage);

        $paginator->getCollection()->transform(
            fn (Product $product): array => $this->productRow($product)
        );

        return response()->json($paginator);
    }

    public function alerts(Request $request): JsonResponse
    {
        $search = trim((string) $request->input('search', ''));
        $perPage = min(max((int) $request->input('per_page', 50), 1), 200);

        $query = $this->applyProductLowStockCondition(
            Product::query()
                ->with([
                    'category:id,name',
                    'supplier:id,name,is_active,satisfaction_rate,phone,email,warranty,origin',
                ])
                ->where('is_active', true)
        );

        if ($search !== '') {
            $like = '%'.mb_strtolower($search).'%';

            $query->where(function (Builder $builder) use ($like): void {
                $builder->whereRaw('LOWER(name) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(COALESCE(reference, \'\')) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(COALESCE(brand, \'\')) LIKE ?', [$like])
                    ->orWhereHas('category', function (Builder $categoryQuery) use ($like): void {
                        $categoryQuery->whereRaw('LOWER(name) LIKE ?', [$like]);
                    })
                    ->orWhereHas('supplier', function (Builder $supplierQuery) use ($like): void {
                        $supplierQuery->whereRaw('LOWER(name) LIKE ?', [$like]);
                    });
            });
        }

        $deficitOrderSql = $this->supportsProductMinStock()
            ? '(CAST(stock AS SIGNED) - CAST(min_stock AS SIGNED)) asc'
            : '(CAST(stock AS SIGNED) - '.self::LOW_STOCK_THRESHOLD.') asc';

        $paginator = $query
            ->orderByRaw('CASE WHEN stock <= 0 THEN 0 ELSE 1 END')
            ->orderByRaw($deficitOrderSql)
            ->orderBy('name')
            ->paginate($perPage);

        $paginator->getCollection()->transform(
            fn (Product $product): array => $this->alertRow($product)
        );

        $summary = [
            'total' => (int) $this->applyProductLowStockCondition(
                Product::query()->where('is_active', true)
            )->count(),
            'critical' => (int) $this->applyProductLowStockCondition(
                Product::query()->where('is_active', true)->where('stock', '>', 0)
            )->count(),
            'out_of_stock' => (int) Product::query()->where('is_active', true)->where('stock', '<=', 0)->count(),
        ];

        return response()->json([
            'message' => 'Alertes stock critiques.',
            'data' => $paginator,
            'summary' => $summary,
        ]);
    }

    public function movements(Request $request): JsonResponse
    {
        $perPage = min(max((int) $request->input('per_page', 15), 1), 100);

        $query = StockMovement::query()->with([
            'product:id,name,reference',
            'warehouse:id,name',
            'location:id,name',
            'user:id,name',
        ]);

        if ($request->filled('search')) {
            $search = '%'.mb_strtolower(trim((string) $request->input('search'))).'%';

            $query->where(function (Builder $query) use ($search): void {
                $query->whereRaw('LOWER(document_number) LIKE ?', [$search])
                    ->orWhereHas('product', function (Builder $productQuery) use ($search): void {
                        $productQuery->whereRaw('LOWER(name) LIKE ?', [$search])
                            ->orWhereRaw('LOWER(reference) LIKE ?', [$search]);
                    });
            });
        }

        if ($request->filled('movement_type')) {
            $movementType = (string) $request->input('movement_type');
            $movementTypes = match ($movementType) {
                'transfer' => [StockMovement::TYPE_TRANSFER_IN, StockMovement::TYPE_TRANSFER_OUT],
                'adjustment' => [StockMovement::TYPE_ADJUSTMENT_IN, StockMovement::TYPE_ADJUSTMENT_OUT],
                default => [$movementType],
            };

            $query->whereIn('movement_type', $movementTypes);
        }

        if ($request->filled('warehouse_id')) {
            $query->where('warehouse_id', (int) $request->input('warehouse_id'));
        }

        if ($request->filled('product_id')) {
            $query->where('product_id', (int) $request->input('product_id'));
        }

        if ($request->filled('date_from')) {
            $query->whereDate('happened_at', '>=', (string) $request->input('date_from'));
        }

        if ($request->filled('date_to')) {
            $query->whereDate('happened_at', '<=', (string) $request->input('date_to'));
        }

        $movements = $query
            ->orderByDesc('happened_at')
            ->orderByDesc('id')
            ->paginate($perPage);

        return response()->json($movements);
    }

    public function warehouses(): JsonResponse
    {
        $warehouses = Warehouse::query()
            ->withCount('locations')
            ->orderBy('name')
            ->get();

        return response()->json([
            'message' => 'Liste des entrepôts.',
            'data' => $warehouses,
        ]);
    }

    public function storeWarehouse(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255', 'unique:warehouses,name'],
            'code' => ['required', 'string', 'max:20', 'unique:warehouses,code'],
            'city' => ['nullable', 'string', 'max:255'],
            'address' => ['nullable', 'string', 'max:1000'],
            'is_default' => ['sometimes', 'boolean'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        $warehouse = DB::transaction(function () use ($validated): Warehouse {
            if (! empty($validated['is_default'])) {
                Warehouse::query()->where('is_default', true)->update(['is_default' => false]);
            }

            return Warehouse::create([
                'name' => $validated['name'],
                'code' => Str::upper($validated['code']),
                'city' => $validated['city'] ?? null,
                'address' => $validated['address'] ?? null,
                'is_default' => (bool) ($validated['is_default'] ?? false),
                'is_active' => (bool) ($validated['is_active'] ?? true),
            ]);
        });

        return response()->json([
            'message' => 'Entrepôt créé avec succès.',
            'data' => $warehouse,
        ], 201);
    }

    public function updateWarehouse(Request $request, Warehouse $warehouse): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:255', 'unique:warehouses,name,'.$warehouse->id],
            'code' => ['sometimes', 'required', 'string', 'max:20', 'unique:warehouses,code,'.$warehouse->id],
            'city' => ['nullable', 'string', 'max:255'],
            'address' => ['nullable', 'string', 'max:1000'],
            'is_default' => ['sometimes', 'boolean'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        DB::transaction(function () use ($validated, $warehouse): void {
            if (! empty($validated['is_default'])) {
                Warehouse::query()
                    ->where('is_default', true)
                    ->whereKeyNot($warehouse->id)
                    ->update(['is_default' => false]);
            }

            if (isset($validated['code'])) {
                $validated['code'] = Str::upper($validated['code']);
            }

            $warehouse->update($validated);
        });

        return response()->json([
            'message' => 'Entrepôt mis à jour avec succès.',
            'data' => $warehouse->fresh(),
        ]);
    }

    public function destroyWarehouse(Warehouse $warehouse): JsonResponse
    {
        if (
            $warehouse->balances()->exists()
            || $warehouse->movements()->exists()
            || $warehouse->locations()->exists()
        ) {
            throw ValidationException::withMessages([
                'warehouse' => ['Cet entrepôt contient des emplacements, des stocks ou des mouvements.'],
            ]);
        }

        $warehouse->delete();

        return response()->json([
            'message' => 'Entrepôt supprimé avec succès.',
        ]);
    }

    public function locations(Request $request): JsonResponse
    {
        $query = Location::query()->with('warehouse:id,name,code');

        if ($request->filled('warehouse_id')) {
            $query->where('warehouse_id', (int) $request->input('warehouse_id'));
        }

        $locations = $query->orderBy('warehouse_id')->orderBy('name')->get();

        return response()->json([
            'message' => 'Liste des emplacements.',
            'data' => $locations,
        ]);
    }

    public function storeLocation(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'warehouse_id' => ['required', 'integer', 'exists:warehouses,id'],
            'name' => ['required', 'string', 'max:255'],
            'code' => [
                'nullable',
                'string',
                'max:50',
                'unique:locations,code,NULL,id,warehouse_id,'.(int) $request->input('warehouse_id'),
            ],
            'description' => ['nullable', 'string', 'max:1000'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        $location = Location::create([
            'warehouse_id' => (int) $validated['warehouse_id'],
            'name' => $validated['name'],
            'code' => isset($validated['code']) ? Str::upper($validated['code']) : null,
            'description' => $validated['description'] ?? null,
            'is_active' => (bool) ($validated['is_active'] ?? true),
        ]);

        return response()->json([
            'message' => 'Emplacement créé avec succès.',
            'data' => $location,
        ], 201);
    }

    public function updateLocation(Request $request, Location $location): JsonResponse
    {
        $validated = $request->validate([
            'warehouse_id' => ['sometimes', 'required', 'integer', 'exists:warehouses,id'],
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'code' => ['nullable', 'string', 'max:50'],
            'description' => ['nullable', 'string', 'max:1000'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        $updatedLocation = DB::transaction(function () use ($location, $validated): Location {
            $lockedLocation = Location::query()
                ->whereKey($location->id)
                ->lockForUpdate()
                ->firstOrFail();

            $targetWarehouseId = (int) ($validated['warehouse_id'] ?? $lockedLocation->warehouse_id);
            $targetCode = array_key_exists('code', $validated)
                ? $validated['code']
                : $lockedLocation->code;

            if ($targetWarehouseId !== (int) $lockedLocation->warehouse_id && (
                $lockedLocation->balances()->exists()
                || $lockedLocation->movements()->exists()
                || $lockedLocation->receptionItems()->exists()
                || $lockedLocation->adjustments()->exists()
            )) {
                throw ValidationException::withMessages([
                    'warehouse_id' => ['Un emplacement avec un historique de stock ne peut pas changer d’entrepôt.'],
                ]);
            }

            if ($targetCode !== null && $targetCode !== '') {
                $normalizedCode = Str::upper($targetCode);
                $duplicate = Location::query()
                    ->where('warehouse_id', $targetWarehouseId)
                    ->where('code', $normalizedCode)
                    ->whereKeyNot($lockedLocation->id)
                    ->exists();

                if ($duplicate) {
                    throw ValidationException::withMessages([
                        'code' => ['Ce code est déjà utilisé dans cet entrepôt.'],
                    ]);
                }

                $validated['code'] = $normalizedCode;
            }

            $lockedLocation->update($validated);

            return $lockedLocation;
        }, 3);

        return response()->json([
            'message' => 'Emplacement mis à jour avec succès.',
            'data' => $updatedLocation->fresh(),
        ]);
    }

    public function destroyLocation(Location $location): JsonResponse
    {
        if ($location->balances()->exists() || $location->movements()->exists()) {
            throw ValidationException::withMessages([
                'location' => ['Cet emplacement contient des stocks ou des mouvements.'],
            ]);
        }

        $location->delete();

        return response()->json([
            'message' => 'Emplacement supprimé avec succès.',
        ]);
    }

    public function suppliers(): JsonResponse
    {
        $suppliers = Supplier::query()
            ->where('is_active', true)
            ->orderBy('name')
            ->get();

        return response()->json([
            'message' => 'Liste des fournisseurs actifs.',
            'data' => $suppliers,
        ]);
    }

    public function receptions(Request $request): JsonResponse
    {
        $perPage = min(max((int) $request->input('per_page', 15), 1), 100);

        $query = SupplierReception::query()->with([
            'supplier:id,name',
            'warehouse:id,name',
            'receivedBy:id,name',
            'items.product:id,name,reference',
        ]);

        if ($request->filled('search')) {
            $search = '%'.mb_strtolower(trim((string) $request->input('search'))).'%';

            $query->where(function (Builder $query) use ($search): void {
                $query->whereRaw('LOWER(reference_number) LIKE ?', [$search])
                    ->orWhereRaw('LOWER(COALESCE(supplier_invoice_number, \'\')) LIKE ?', [$search]);
            });
        }

        $receptions = $query->orderByDesc('received_at')->orderByDesc('id')->paginate($perPage);

        return response()->json([
            'message' => 'Liste des réceptions fournisseur.',
            'data' => $receptions,
        ]);
    }

    public function showReception(SupplierReception $reception): JsonResponse
    {
        return response()->json([
            'message' => 'Détails de la réception fournisseur.',
            'data' => $reception->load([
                'supplier',
                'warehouse',
                'receivedBy:id,name',
                'items.product:id,name,reference',
                'items.location:id,name',
            ]),
        ]);
    }

    public function storeReception(Request $request): JsonResponse
    {
        $incomingIdempotencyKey = $request->filled('idempotency_key')
            ? (string) $request->input('idempotency_key')
            : ($request->filled('reference_number')
                ? 'reception:'.$request->input('reference_number')
                : null);

        $existingReception = $incomingIdempotencyKey !== null
            ? SupplierReception::query()->where('idempotency_key', $incomingIdempotencyKey)->first()
            : null;

        $referenceNumberRule = Rule::unique('supplier_receptions', 'reference_number');

        if ($existingReception) {
            $referenceNumberRule->ignore($existingReception->id);
        }

        $validated = $request->validate([
            'supplier_id' => ['nullable', 'integer', 'exists:suppliers,id'],
            'warehouse_id' => ['required', 'integer', 'exists:warehouses,id'],
            'reference_number' => ['sometimes', 'nullable', 'string', 'max:255', $referenceNumberRule],
            'supplier_invoice_number' => ['nullable', 'string', 'max:255'],
            'received_at' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'items' => ['required', 'array', 'min:1', 'max:100'],
            'items.*.product_id' => ['required', 'integer', 'exists:products,id'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:100000'],
            'items.*.location_id' => ['nullable', 'integer', 'exists:locations,id'],
            'items.*.unit_cost' => ['nullable', 'numeric', 'min:0'],
            'idempotency_key' => ['nullable', 'string', 'max:150'],
        ]);

        if ($existingReception) {
            $this->assertSameReceptionOperation($existingReception, $validated);

            return $this->receptionResponse($existingReception, true);
        }

        if (! empty($validated['supplier_id']) && ! Supplier::query()->whereKey($validated['supplier_id'])->where('is_active', true)->exists()) {
            throw ValidationException::withMessages([
                'supplier_id' => ['Ce fournisseur n’est pas actif.'],
            ]);
        }

        foreach ($validated['items'] as $index => $item) {
            if (empty($item['location_id'])) {
                continue;
            }

            $belongsToWarehouse = Location::query()
                ->whereKey((int) $item['location_id'])
                ->where('warehouse_id', (int) $validated['warehouse_id'])
                ->exists();

            if (! $belongsToWarehouse) {
                throw ValidationException::withMessages([
                    'items.'.$index.'.location_id' => ['L’emplacement sélectionné n’appartient pas à cet entrepôt.'],
                ]);
            }
        }

        $referenceNumber = $validated['reference_number'] ?? 'REC-'.now()->format('Ymd').'-'.Str::upper(Str::random(6));
        $idempotencyKey = $validated['idempotency_key']
            ?? $incomingIdempotencyKey
            ?? 'reception:'.$referenceNumber;
        $receivedAt = $request->filled('received_at')
            ? Carbon::parse((string) $request->input('received_at'))
            : now();

        try {
            [$reception, $replayed] = DB::transaction(function () use ($validated, $referenceNumber, $idempotencyKey, $receivedAt): array {
                $existing = SupplierReception::query()
                    ->where('idempotency_key', $idempotencyKey)
                    ->first();

                if ($existing) {
                    $this->assertSameReceptionOperation($existing, $validated);

                    return [$existing, true];
                }

                $reception = SupplierReception::create([
                    'supplier_id' => $validated['supplier_id'] ?? null,
                    'warehouse_id' => (int) $validated['warehouse_id'],
                    'reference_number' => $referenceNumber,
                    'supplier_invoice_number' => $validated['supplier_invoice_number'] ?? null,
                    'received_by' => auth()->id(),
                    'received_at' => $receivedAt,
                    'total_cost' => null,
                    'status' => 'completed',
                    'idempotency_key' => $idempotencyKey,
                    'notes' => $validated['notes'] ?? null,
                ]);

                $totalCost = null;

                foreach ($validated['items'] as $index => $item) {
                    $product = Product::findOrFail((int) $item['product_id']);
                    $unitCost = isset($item['unit_cost']) ? (float) $item['unit_cost'] : null;

                    $receptionItem = StockMovement::recordReceptionItem(
                        $reception,
                        $product,
                        (int) $item['quantity'],
                        $unitCost,
                        [
                            'location_id' => $item['location_id'] ?? null,
                            'idempotency_key' => 'reception_item:'.$idempotencyKey.':'.$index,
                        ]
                    );

                    if ($receptionItem->line_total !== null) {
                        $totalCost = ($totalCost ?? 0) + (float) $receptionItem->line_total;
                    }
                }

                SupplierReception::query()
                    ->whereKey($reception->id)
                    ->update([
                        'total_cost' => $totalCost !== null ? round($totalCost, 2) : null,
                        'received_at' => $receivedAt,
                        'updated_at' => now(),
                    ]);

                $reception->refresh();

                return [$reception, false];
            }, 3);
        } catch (QueryException $exception) {
            $existing = SupplierReception::query()
                ->where('idempotency_key', $idempotencyKey)
                ->first();

            if ($existing) {
                $this->assertSameReceptionOperation($existing, $validated);

                return $this->receptionResponse($existing, true);
            }

            throw $exception;
        }

        return $this->receptionResponse($reception, $replayed);
    }

    public function adjustments(Request $request): JsonResponse
    {
        $perPage = min(max((int) $request->input('per_page', 15), 1), 100);

        $adjustments = StockAdjustment::query()
            ->with([
                'product:id,name,reference',
                'warehouse:id,name',
                'location:id,name',
                'user:id,name',
            ])
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate($perPage);

        return response()->json([
            'message' => 'Liste des ajustements de stock.',
            'data' => $adjustments,
        ]);
    }

    public function storeAdjustment(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'product_id' => ['required', 'integer', 'exists:products,id'],
            'warehouse_id' => ['required', 'integer', 'exists:warehouses,id'],
            'location_id' => ['nullable', 'integer', 'exists:locations,id'],
            'direction' => ['required', 'string', 'in:in,out'],
            'quantity' => ['required', 'integer', 'min:1', 'max:100000'],
            'reason' => ['required', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'unit_price' => ['nullable', 'numeric', 'min:0'],
            'idempotency_key' => ['nullable', 'string', 'max:150'],
        ]);

        $idempotencyKey = $validated['idempotency_key'] ?? 'adjustment:'.Str::uuid()->toString();
        $locationId = isset($validated['location_id']) ? (int) $validated['location_id'] : null;

        $existingAdjustment = StockAdjustment::query()
            ->where('idempotency_key', $idempotencyKey)
            ->first();

        if ($existingAdjustment) {
            $this->assertSameFields([
                'product_id' => (int) $existingAdjustment->product_id,
                'warehouse_id' => (int) $existingAdjustment->warehouse_id,
                'location_id' => $existingAdjustment->location_id === null ? null : (int) $existingAdjustment->location_id,
                'direction' => $existingAdjustment->direction,
                'quantity' => (int) $existingAdjustment->quantity,
                'reason' => $existingAdjustment->reason,
                'notes' => $existingAdjustment->notes,
            ], [
                'product_id' => (int) $validated['product_id'],
                'warehouse_id' => (int) $validated['warehouse_id'],
                'location_id' => $locationId,
                'direction' => $validated['direction'],
                'quantity' => (int) $validated['quantity'],
                'reason' => $validated['reason'],
                'notes' => $validated['notes'] ?? null,
            ]);

            $movement = StockMovement::query()
                ->where('idempotency_key', 'stock_adjustment:'.$existingAdjustment->id)
                ->first();

            if ($movement) {
                StockMovement::assertSameOperation($movement, [
                    'product_id' => (int) $validated['product_id'],
                    'warehouse_id' => (int) $validated['warehouse_id'],
                    'location_id' => $locationId,
                    'movement_type' => $validated['direction'] === StockMovement::DIRECTION_IN
                        ? StockMovement::TYPE_ADJUSTMENT_IN
                        : StockMovement::TYPE_ADJUSTMENT_OUT,
                    'direction' => $validated['direction'],
                    'quantity' => (int) $validated['quantity'],
                ]);

                $this->assertSameFields([
                    'unit_price' => $movement->unit_price,
                ], [
                    'unit_price' => $validated['unit_price'] ?? null,
                ]);
            }

            return response()->json([
                'message' => 'Cet ajustement a déjà été appliqué.',
                'data' => [
                    'adjustment' => $existingAdjustment->load(['product', 'warehouse', 'location', 'user']),
                    'movement' => $movement,
                ],
                'replayed' => true,
            ]);
        }

        $product = Product::findOrFail((int) $validated['product_id']);

        $movement = StockMovement::recordAdjustment(
            $product,
            (int) $validated['warehouse_id'],
            (string) $validated['direction'],
            (int) $validated['quantity'],
            [
                'location_id' => $validated['location_id'] ?? null,
                'reason' => $validated['reason'],
                'notes' => $validated['notes'] ?? null,
                'unit_price' => $validated['unit_price'] ?? null,
                'user_id' => auth()->id(),
                'idempotency_key' => $idempotencyKey,
            ]
        );

        $adjustment = StockAdjustment::query()
            ->where('idempotency_key', $idempotencyKey)
            ->firstOrFail();

        return response()->json([
            'message' => 'Ajustement de stock appliqué avec succès.',
            'data' => [
                'adjustment' => $adjustment->load(['product', 'warehouse', 'location', 'user']),
                'movement' => $movement,
            ],
            'replayed' => false,
        ], 201);
    }

    public function storeMovement(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'movement_type' => ['required', 'string', 'in:entry,exit,transfer'],
            'product_id' => ['required', 'integer', 'exists:products,id'],
            'warehouse_id' => ['required', 'integer', 'exists:warehouses,id'],
            'location_id' => ['nullable', 'integer', 'exists:locations,id'],
            'destination_warehouse_id' => ['required_if:movement_type,transfer', 'nullable', 'integer', 'exists:warehouses,id'],
            'destination_location_id' => ['nullable', 'integer', 'exists:locations,id'],
            'quantity' => ['required', 'integer', 'min:1', 'max:100000'],
            'unit_cost' => ['nullable', 'numeric', 'min:0'],
            'unit_price' => ['nullable', 'numeric', 'min:0'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'document_number' => ['nullable', 'string', 'max:255'],
            'idempotency_key' => ['required', 'string', 'max:150'],
        ]);

        $product = Product::findOrFail((int) $validated['product_id']);
        $idempotencyKey = (string) $validated['idempotency_key'];
        $replayed = StockMovement::query()->where('idempotency_key', $idempotencyKey)->exists();

        $options = [
            'location_id' => $validated['location_id'] ?? null,
            'unit_cost' => $validated['unit_cost'] ?? null,
            'unit_price' => $validated['unit_price'] ?? null,
            'user_id' => auth()->id(),
            'document_number' => $validated['document_number'] ?? null,
            'notes' => $validated['notes'] ?? null,
            'idempotency_key' => $idempotencyKey,
        ];

        $movement = match ($validated['movement_type']) {
            'entry' => StockMovement::recordIn($product, (int) $validated['warehouse_id'], (int) $validated['quantity'], $options),
            'exit' => StockMovement::recordOut($product, (int) $validated['warehouse_id'], (int) $validated['quantity'], $options),
            'transfer' => StockMovement::recordTransfer(
                $product,
                (int) $validated['warehouse_id'],
                (int) $validated['destination_warehouse_id'],
                (int) $validated['quantity'],
                array_merge($options, [
                    'from_location_id' => $validated['location_id'] ?? null,
                    'to_location_id' => $validated['destination_location_id'] ?? null,
                ])
            ),
        };

        return response()->json([
            'message' => $replayed ? 'Mouvement déjà enregistré.' : 'Mouvement de stock enregistré avec succès.',
            'data' => $movement->load(['product', 'warehouse', 'location', 'user']),
            'replayed' => $replayed,
        ], $replayed ? 200 : 201);
    }

    public function export(Request $request): StreamedResponse
    {
        $products = $this->productQuery($request)
            ->orderBy('products.name')
            ->orderBy('stock_balances.warehouse_id')
            ->orderBy('stock_balances.location_id')
            ->get();

        return response()->stream(function () use ($products): void {
            $handle = fopen('php://output', 'w');

            fwrite($handle, "\xEF\xBB\xBF");
            fputcsv($handle, [
                'Produit',
                'Référence',
                'Marque',
                'Entrepôt',
                'Emplacement',
                'Quantité',
                'Quantité valorisée',
                'PUMP',
                'Valeur achat',
                'Valeur vente',
                'Valeur vente valorisée',
                'Statut',
            ], ';');

            foreach ($products as $product) {
                $row = $this->productRow($product);

                fputcsv($handle, [
                    $row['product']['name'],
                    $row['product']['reference'],
                    $row['product']['brand'],
                    $row['warehouse']['name'] ?? '',
                    $row['location']['name'] ?? '',
                    $row['quantity'],
                    $row['valued_quantity'],
                    $row['pump'] ? 'oui' : 'non',
                    $row['purchase_value'] ?? '',
                    $row['sale_value'],
                    $row['valued_sale_value'],
                    $row['status'],
                ], ';');
            }

            fclose($handle);
        }, 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="stock-export.csv"',
        ]);
    }

    private function productQuery(Request $request): Builder
    {
        $query = Product::query()
            ->leftJoin('stock_balances', 'stock_balances.product_id', '=', 'products.id')
            ->leftJoin('warehouses', 'warehouses.id', '=', 'stock_balances.warehouse_id')
            ->leftJoin('locations', 'locations.id', '=', 'stock_balances.location_id')
            ->select([
                'products.*',
                'stock_balances.id as balance_id',
                'stock_balances.quantity as balance_quantity',
                'stock_balances.valued_quantity as balance_valued_quantity',
                'stock_balances.average_cost as balance_average_cost',
                'warehouses.id as warehouse_id',
                'warehouses.name as warehouse_name',
                'warehouses.code as warehouse_code',
                'locations.id as location_id',
                'locations.name as location_name',
                'locations.code as location_code',
            ]);

        if ($request->filled('search')) {
            $search = '%'.mb_strtolower(trim((string) $request->input('search'))).'%';

            $query->where(function (Builder $query) use ($search): void {
                $query->whereRaw('LOWER(products.name) LIKE ?', [$search])
                    ->orWhereRaw('LOWER(COALESCE(products.reference, \'\')) LIKE ?', [$search])
                    ->orWhereRaw('LOWER(COALESCE(products.brand, \'\')) LIKE ?', [$search]);
            });
        }

        if ($request->filled('brand')) {
            $query->where('products.brand', $request->input('brand'));
        }

        if ($request->filled('warehouse_id')) {
            $query->where('stock_balances.warehouse_id', (int) $request->input('warehouse_id'));
        }

        $thresholdSql = $this->productLowStockThresholdSql();

        if ($request->input('status') === 'out_of_stock') {
            $query->whereRaw('COALESCE(stock_balances.quantity, 0) <= ?', [0]);
        } elseif ($request->input('status') === 'low_stock') {
            $query->whereRaw('COALESCE(stock_balances.quantity, 0) > ?', [0])
                ->whereRaw('COALESCE(stock_balances.quantity, 0) <= '.$thresholdSql);
        } elseif ($request->input('status') === 'in_stock') {
            $query->whereRaw('COALESCE(stock_balances.quantity, 0) > '.$thresholdSql);
        }

        return $query;
    }

    private function productRow(Product $product): array
    {
        $quantity = (int) ($product->balance_quantity ?? 0);
        $valuedQuantity = max(0, min($quantity, (int) ($product->balance_valued_quantity ?? 0)));
        $unvaluedQuantity = max(0, $quantity - $valuedQuantity);
        $pump = $product->balance_average_cost === null || $valuedQuantity <= 0
            ? null
            : (float) $product->balance_average_cost;

        return [
            'id' => $product->balance_id === null ? null : (int) $product->balance_id,
            'product' => [
                'id' => (int) $product->id,
                'name' => $product->name,
                'reference' => $product->reference,
                'brand' => $product->brand,
                'image_url' => $product->image_url,
                'price' => (float) $product->price,
            ],
            'warehouse' => $product->warehouse_id === null ? null : [
                'id' => (int) $product->warehouse_id,
                'name' => $product->warehouse_name,
                'code' => $product->warehouse_code,
            ],
            'location' => $product->location_id === null ? null : [
                'id' => (int) $product->location_id,
                'name' => $product->location_name,
                'code' => $product->location_code,
            ],
            'quantity' => $quantity,
            'valued_quantity' => $valuedQuantity,
            'unvalued_quantity' => $unvaluedQuantity,
            'pump' => $pump,
            'purchase_value' => $pump === null
                ? null
                : round($valuedQuantity * $pump, 2),
            'sale_value' => round((float) $quantity * (float) $product->price, 2),
            'valued_sale_value' => round($valuedQuantity * (float) $product->price, 2),
            'status' => $this->stockStatus($quantity, $this->minStockForProduct($product)),
        ];
    }

    private function alertRow(Product $product): array
    {
        $stock = (int) $product->stock;
        $minStock = $this->minStockForProduct($product);
        $deficit = max(0, $minStock - $stock);
        $recommendedQty = $stock <= 0 ? max($minStock, 1) : $deficit;

        return [
            'id' => (int) $product->id,
            'name' => $product->name,
            'reference' => $product->reference,
            'brand' => $product->brand,
            'image_url' => $product->image_url,
            'stock' => $stock,
            'min_stock' => $minStock,
            'deficit' => $deficit,
            'recommended_qty' => $recommendedQty,
            'level' => $this->criticalityLevel($stock, $minStock),
            'category' => $product->category ? [
                'id' => (int) $product->category->id,
                'name' => $product->category->name,
            ] : null,
            'supplier' => $product->supplier ? [
                'id' => (int) $product->supplier->id,
                'name' => $product->supplier->name,
                'is_active' => (bool) $product->supplier->is_active,
                'satisfaction_rate' => $product->supplier->satisfaction_rate,
                'phone' => $product->supplier->phone,
                'email' => $product->supplier->email,
                'warranty' => $product->supplier->warranty,
                'origin' => $product->supplier->origin,
            ] : null,
        ];
    }

    private function criticalityLevel(int $stock, int $minStock): string
    {
        if ($stock <= 0) {
            return 'out_of_stock';
        }

        if ($minStock > 0 && $stock <= (int) ceil($minStock * 0.5)) {
            return 'critical';
        }

        return 'warning';
    }

    private function stockStatus(int $quantity, ?int $minStock = null): string
    {
        $threshold = max(0, (int) ($minStock ?? self::LOW_STOCK_THRESHOLD));

        if ($quantity <= 0) {
            return 'out_of_stock';
        }

        if ($quantity <= $threshold) {
            return 'low_stock';
        }

        return 'in_stock';
    }

    private function assertSameReceptionOperation(SupplierReception $reception, array $validated): void
    {
        $expected = [
            'warehouse_id' => (int) $validated['warehouse_id'],
        ];
        $actual = [
            'warehouse_id' => (int) $reception->warehouse_id,
        ];

        if (array_key_exists('supplier_id', $validated)) {
            $expected['supplier_id'] = $validated['supplier_id'] === null ? null : (int) $validated['supplier_id'];
            $actual['supplier_id'] = $reception->supplier_id === null ? null : (int) $reception->supplier_id;
        }

        if (! empty($validated['reference_number'])) {
            $expected['reference_number'] = $validated['reference_number'];
            $actual['reference_number'] = $reception->reference_number;
        }

        if (array_key_exists('supplier_invoice_number', $validated)) {
            $expected['supplier_invoice_number'] = $validated['supplier_invoice_number'];
            $actual['supplier_invoice_number'] = $reception->supplier_invoice_number;
        }

        if (array_key_exists('notes', $validated)) {
            $expected['notes'] = $validated['notes'];
            $actual['notes'] = $reception->notes;
        }

        $this->assertSameFields($actual, $expected);

        if (! empty($validated['received_at'])) {
            $requestedReceivedAt = Carbon::parse((string) $validated['received_at'])->format('Y-m-d H:i:s');
            $existingReceivedAt = $reception->received_at?->format('Y-m-d H:i:s');

            if ($existingReceivedAt !== $requestedReceivedAt) {
                $this->throwIdempotencyMismatch();
            }
        }

        $existingItems = $reception->items()->orderBy('id')->get();

        if ($existingItems->count() !== count($validated['items'])) {
            $this->throwIdempotencyMismatch();
        }

        foreach ($validated['items'] as $index => $item) {
            $existingItem = $existingItems[$index] ?? null;

            if ($existingItem === null) {
                $this->throwIdempotencyMismatch();
            }

            $this->assertSameFields([
                'product_id' => (int) $existingItem->product_id,
                'quantity' => (int) $existingItem->quantity,
                'location_id' => $existingItem->location_id === null ? null : (int) $existingItem->location_id,
                'unit_cost' => $existingItem->unit_cost,
            ], [
                'product_id' => (int) $item['product_id'],
                'quantity' => (int) $item['quantity'],
                'location_id' => isset($item['location_id']) ? (int) $item['location_id'] : null,
                'unit_cost' => $item['unit_cost'] ?? null,
            ]);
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

    private function receptionResponse(SupplierReception $reception, bool $replayed): JsonResponse
    {
        return response()->json([
            'message' => $replayed
                ? 'Cette réception a déjà été enregistrée.'
                : 'Réception fournisseur enregistrée avec succès.',
            'data' => $reception->load([
                'supplier:id,name',
                'warehouse:id,name',
                'receivedBy:id,name',
                'items.product:id,name,reference',
                'items.location:id,name',
            ]),
            'replayed' => $replayed,
        ], $replayed ? 200 : 201);
    }
}
