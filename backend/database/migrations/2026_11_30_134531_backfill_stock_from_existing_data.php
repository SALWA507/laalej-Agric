<?php

use Carbon\Carbon;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $balancesExist = DB::table('stock_balances')->exists();
        $movementsExist = DB::table('stock_movements')->exists();

        if ($balancesExist !== $movementsExist) {
            throw new RuntimeException(
                'Backfill des stocks impossible : état partiel détecté (soldes ou mouvements uniquement).'
            );
        }

        if ($balancesExist) {
            $this->assertExistingStockIsComplete();

            return;
        }

        if ($this->hasRecordedReturns()) {
            throw new RuntimeException(
                'Backfill des stocks impossible : des retours physiques sont déjà enregistrés. Rejouez le backfill uniquement sur un historique sans retours.'
            );
        }

        DB::transaction(function (): void {
            $casablancaId = $this->ensureWarehouse('Casablanca', 'CAS', true);
            $this->ensureWarehouse('Meknès', 'MEK', false);

            DB::table('products')->chunkById(100, function ($products) use ($casablancaId): void {
                foreach ($products as $product) {
                    $this->backfillProduct($product, $casablancaId);
                }
            });

            $productStock = (int) DB::table('products')->sum('stock');
            $balanceStock = (int) DB::table('stock_balances')->sum('quantity');

            if ($balanceStock !== $productStock) {
                throw new RuntimeException(
                    'Backfill des stocks impossible : '.$balanceStock.' unités dans les soldes pour '.$productStock.' unités produits.'
                );
            }
        });
    }

    private function assertExistingStockIsComplete(): void
    {
        $productCount = (int) DB::table('products')->count();
        $balancedProductCount = (int) DB::table('stock_balances')->distinct()->count('product_id');

        if ($productCount !== $balancedProductCount) {
            throw new RuntimeException(
                'Backfill des stocks impossible : tous les produits ne disposent pas d’un solde Stock.'
            );
        }

        $hasMismatch = DB::table('products')
            ->leftJoin('stock_balances', 'stock_balances.product_id', '=', 'products.id')
            ->groupBy('products.id', 'products.stock')
            ->havingRaw('COALESCE(SUM(stock_balances.quantity), 0) <> products.stock')
            ->exists();

        if ($hasMismatch) {
            throw new RuntimeException(
                'Backfill des stocks impossible : les soldes Stock ne correspondent pas au stock des produits.'
            );
        }
    }

    private function hasRecordedReturns(): bool
    {
        if (
            Schema::hasColumn('order_items', 'returned_quantity')
            && (int) DB::table('order_items')->sum('returned_quantity') > 0
        ) {
            return true;
        }

        return Schema::hasColumn('pos_sale_items', 'returned_quantity')
            && (int) DB::table('pos_sale_items')->sum('returned_quantity') > 0;
    }

    public function down(): void
    {
        $liveMovementsExist = DB::table('stock_movements')
            ->where(function ($query): void {
                $query->whereNull('idempotency_key')
                    ->orWhere('idempotency_key', 'not like', 'backfill:%');
            })
            ->exists();

        if ($liveMovementsExist) {
            throw new RuntimeException(
                'Rollback du backfill refusé : des mouvements de stock réels ont été créés après le backfill.'
            );
        }

        DB::transaction(function (): void {
            $backfillBalances = DB::table('stock_movements')
                ->where('idempotency_key', 'like', 'backfill:%')
                ->select('product_id', 'warehouse_id')
                ->distinct()
                ->get();

            DB::table('stock_movements')
                ->where('idempotency_key', 'like', 'backfill:%')
                ->delete();

            foreach ($backfillBalances as $balance) {
                DB::table('stock_balances')
                    ->where('product_id', $balance->product_id)
                    ->where('warehouse_id', $balance->warehouse_id)
                    ->whereNull('location_id')
                    ->delete();
            }
        });
    }

    private function ensureWarehouse(string $name, string $code, bool $isDefault): int
    {
        $now = now();
        $existing = DB::table('warehouses')->where('name', $name)->first();

        if ($existing) {
            $codeConflict = DB::table('warehouses')
                ->where('code', $code)
                ->where('id', '!=', $existing->id)
                ->exists();

            if ($codeConflict) {
                throw new RuntimeException(
                    'Backfill des stocks impossible : le code « '.$code.' » est déjà utilisé par un autre entrepôt.'
                );
            }
        } else {
            $codeConflict = DB::table('warehouses')->where('code', $code)->exists();

            if ($codeConflict) {
                throw new RuntimeException(
                    'Backfill des stocks impossible : le code « '.$code.' » existe déjà pour un entrepôt différent de « '.$name.' ».'
                );
            }
        }

        if ($isDefault) {
            DB::table('warehouses')->where('is_default', true)->update([
                'is_default' => false,
                'updated_at' => $now,
            ]);
        }

        if ($existing) {
            DB::table('warehouses')->where('id', $existing->id)->update([
                'code' => $code,
                'is_default' => $isDefault,
                'is_active' => true,
                'updated_at' => $now,
            ]);

            return (int) $existing->id;
        }

        return (int) DB::table('warehouses')->insertGetId([
            'name' => $name,
            'code' => $code,
            'city' => $name,
            'address' => null,
            'is_default' => $isDefault,
            'is_active' => true,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    private function backfillProduct(object $product, int $warehouseId): void
    {
        $productId = (int) $product->id;
        $currentStock = (int) $product->stock;

        $orderRows = DB::table('order_items as oi')
            ->join('orders as o', 'o.id', '=', 'oi.order_id')
            ->where('oi.product_id', $productId)
            ->select([
                'oi.id as item_id',
                'oi.quantity',
                'oi.unit_price',
                'oi.created_at as item_created_at',
                'o.id as order_id',
                'o.user_id',
                'o.order_number',
                'o.status as order_status',
                'o.created_at as order_created_at',
                'o.updated_at as order_updated_at',
            ])
            ->get();

        $posRows = DB::table('pos_sale_items as psi')
            ->join('pos_sales as ps', 'ps.id', '=', 'psi.pos_sale_id')
            ->where('psi.product_id', $productId)
            ->select([
                'psi.id as item_id',
                'psi.quantity',
                'psi.unit_price',
                'psi.created_at as item_created_at',
                'ps.id as sale_id',
                'ps.cashier_id',
                'ps.sale_number',
                'ps.created_at as sale_created_at',
            ])
            ->get();

        $outQuantity = (int) $orderRows->sum('quantity') + (int) $posRows->sum('quantity');
        $restockQuantity = (int) $orderRows
            ->filter(fn (object $row): bool => $row->order_status === 'cancelled')
            ->sum('quantity');

        $openingStock = $currentStock + $outQuantity - $restockQuantity;

        if ($openingStock < 0) {
            throw new RuntimeException(
                'Backfill des stocks impossible : stock initial négatif pour le produit '.$productId.'.'
            );
        }

        $now = now();

        DB::table('stock_balances')->insert([
            'product_id' => $productId,
            'warehouse_id' => $warehouseId,
            'location_id' => null,
            'quantity' => $currentStock,
            'average_cost' => null,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        $events = [];
        $sequence = 0;

        foreach ($orderRows as $row) {
            $events[] = $this->movementEvent([
                'happened_at' => $this->timestampValue($row->order_created_at ?? $row->item_created_at),
                'sequence' => $sequence++,
                'direction' => 'out',
                'quantity' => (int) $row->quantity,
                'movement_type' => 'order',
                'product_id' => $productId,
                'warehouse_id' => $warehouseId,
                'unit_price' => $row->unit_price,
                'user_id' => $row->user_id,
                'reference_type' => 'order',
                'reference_id' => (int) $row->order_id,
                'document_number' => $row->order_number,
                'idempotency_key' => 'backfill:order:'.$row->item_id,
            ]);

            if ($row->order_status === 'cancelled') {
                $events[] = $this->movementEvent([
                    'happened_at' => $this->timestampValue($row->order_updated_at ?? $row->item_created_at),
                    'sequence' => $sequence++,
                    'direction' => 'in',
                    'quantity' => (int) $row->quantity,
                    'movement_type' => 'order_cancellation',
                    'product_id' => $productId,
                    'warehouse_id' => $warehouseId,
                    'unit_price' => $row->unit_price,
                    'user_id' => $row->user_id,
                    'reference_type' => 'order',
                    'reference_id' => (int) $row->order_id,
                    'document_number' => $row->order_number,
                    'idempotency_key' => 'backfill:order_cancellation:'.$row->item_id,
                ]);
            }
        }

        foreach ($posRows as $row) {
            $events[] = $this->movementEvent([
                'happened_at' => $this->timestampValue($row->sale_created_at ?? $row->item_created_at),
                'sequence' => $sequence++,
                'direction' => 'out',
                'quantity' => (int) $row->quantity,
                'movement_type' => 'pos_sale',
                'product_id' => $productId,
                'warehouse_id' => $warehouseId,
                'unit_price' => $row->unit_price,
                'user_id' => $row->cashier_id,
                'reference_type' => 'pos_sale',
                'reference_id' => (int) $row->sale_id,
                'document_number' => $row->sale_number,
                'idempotency_key' => 'backfill:pos_sale:'.$row->item_id,
            ]);
        }

        usort($events, fn (array $left, array $right): int => (
            [$left['happened_at'], $left['sequence']] <=> [$right['happened_at'], $right['sequence']]
        ));

        $openingAt = $events === []
            ? $this->timestampValue($product->created_at ?? null)
            : Carbon::parse($events[0]['happened_at'])->subSecond()->toDateTimeString();

        $runningStock = $openingStock;

        $this->insertMovement($this->movementEvent([
            'happened_at' => $openingAt,
            'sequence' => -1,
            'direction' => 'in',
            'quantity' => $openingStock,
            'movement_type' => 'opening_inventory',
            'product_id' => $productId,
            'warehouse_id' => $warehouseId,
            'unit_price' => null,
            'user_id' => null,
            'reference_type' => null,
            'reference_id' => null,
            'document_number' => null,
            'idempotency_key' => 'backfill:opening_inventory:'.$productId,
        ]), 0, $openingStock);

        foreach ($events as $event) {
            $before = $runningStock;
            $runningStock += $event['direction'] === 'in' ? $event['quantity'] : -$event['quantity'];

            $this->insertMovement($event, $before, $runningStock);
        }

        if ($runningStock !== $currentStock) {
            throw new RuntimeException(
                'Backfill des stocks impossible : solde final incohérent pour le produit '.$productId.'.'
            );
        }
    }

    private function movementEvent(array $attributes): array
    {
        return array_merge([
            'product_id' => null,
            'warehouse_id' => null,
            'location_id' => null,
            'movement_type' => null,
            'direction' => null,
            'quantity' => 0,
            'unit_cost' => null,
            'unit_price' => null,
            'user_id' => null,
            'reference_type' => null,
            'reference_id' => null,
            'document_number' => null,
            'idempotency_key' => null,
            'notes' => null,
            'happened_at' => null,
        ], $attributes);
    }

    private function insertMovement(array $movement, int $quantityBefore, int $quantityAfter): void
    {
        $now = now();

        DB::table('stock_movements')->insert([
            'product_id' => $movement['product_id'],
            'warehouse_id' => $movement['warehouse_id'],
            'location_id' => $movement['location_id'],
            'movement_type' => $movement['movement_type'],
            'direction' => $movement['direction'],
            'quantity' => $movement['quantity'],
            'quantity_before' => $quantityBefore,
            'quantity_after' => $quantityAfter,
            'unit_cost' => $movement['unit_cost'],
            'unit_price' => $movement['unit_price'],
            'user_id' => $movement['user_id'],
            'reference_type' => $movement['reference_type'],
            'reference_id' => $movement['reference_id'],
            'document_number' => $movement['document_number'],
            'idempotency_key' => $movement['idempotency_key'],
            'notes' => $movement['notes'],
            'happened_at' => $movement['happened_at'],
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    private function timestampValue(mixed $value): string
    {
        if ($value === null || $value === '') {
            return now()->toDateTimeString();
        }

        return Carbon::parse($value)->toDateTimeString();
    }
};
