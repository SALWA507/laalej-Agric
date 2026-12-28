<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use RuntimeException;

class StockMovement extends Model
{
    public const TYPE_OPENING_INVENTORY = 'opening_inventory';

    public const TYPE_ENTRY = 'entry';

    public const TYPE_EXIT = 'exit';

    public const TYPE_TRANSFER_IN = 'transfer_in';

    public const TYPE_TRANSFER_OUT = 'transfer_out';

    public const TYPE_ADJUSTMENT_IN = 'adjustment_in';

    public const TYPE_ADJUSTMENT_OUT = 'adjustment_out';

    public const TYPE_RECEPTION = 'reception';

    public const TYPE_ORDER = 'order';

    public const TYPE_ORDER_CANCELLATION = 'order_cancellation';

    public const TYPE_ORDER_REFUND = 'order_refund';

    public const TYPE_ORDER_RETURN = 'order_return';

    public const TYPE_POS_SALE = 'pos_sale';

    public const TYPE_POS_SALE_CANCELLATION = 'pos_sale_cancellation';

    public const TYPE_POS_SALE_RETURN = 'pos_sale_return';

    public const DIRECTION_IN = 'in';

    public const DIRECTION_OUT = 'out';

    protected $fillable = [
        'product_id',
        'warehouse_id',
        'location_id',
        'movement_type',
        'direction',
        'quantity',
        'quantity_before',
        'quantity_after',
        'unit_cost',
        'unit_price',
        'user_id',
        'reference_type',
        'reference_id',
        'document_number',
        'idempotency_key',
        'notes',
        'happened_at',
    ];

    protected function casts(): array
    {
        return [
            'quantity' => 'integer',
            'quantity_before' => 'integer',
            'quantity_after' => 'integer',
            'unit_cost' => 'decimal:4',
            'unit_price' => 'decimal:2',
            'happened_at' => 'datetime',
        ];
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function warehouse(): BelongsTo
    {
        return $this->belongsTo(Warehouse::class);
    }

    public function location(): BelongsTo
    {
        return $this->belongsTo(Location::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public static function defaultWarehouseId(): int
    {
        $warehouseId = Warehouse::query()
            ->where('is_default', true)
            ->where('is_active', true)
            ->value('id');

        if ($warehouseId === null) {
            $warehouseId = Warehouse::query()
                ->where('is_active', true)
                ->orderBy('id')
                ->value('id');
        }

        if ($warehouseId === null) {
            throw new RuntimeException('Aucun entrepôt actif disponible.');
        }

        return (int) $warehouseId;
    }

    public static function availableQuantity(Product $product, int $warehouseId, ?int $locationId = null): int
    {
        $query = StockBalance::query()
            ->where('product_id', $product->id)
            ->where('warehouse_id', $warehouseId);

        if ($locationId === null) {
            $query->whereNull('location_id');
        } else {
            $query->where('location_id', $locationId);
        }

        return (int) ($query->value('quantity') ?? 0);
    }

    public static function recordIn(Product $product, int $warehouseId, int $quantity, array $options = []): self
    {
        if ($quantity <= 0) {
            throw ValidationException::withMessages([
                'quantity' => ['La quantité doit être supérieure à zéro.'],
            ]);
        }

        $movementType = (string) ($options['movement_type'] ?? self::TYPE_ENTRY);
        $idempotencyKey = $options['idempotency_key'] ?? null;

        return DB::transaction(function () use ($product, $warehouseId, $quantity, $options, $movementType, $idempotencyKey): self {
            $lockedProduct = Product::whereKey($product->id)->lockForUpdate()->firstOrFail();
            $locationId = self::normalizeLocationId($options['location_id'] ?? null, $warehouseId);

            $existing = self::existingMovement($idempotencyKey);

            if ($existing) {
                self::assertSameOperation($existing, [
                    'product_id' => $lockedProduct->id,
                    'warehouse_id' => $warehouseId,
                    'location_id' => $locationId,
                    'movement_type' => $movementType,
                    'direction' => self::DIRECTION_IN,
                    'quantity' => $quantity,
                ]);

                return $existing;
            }

            $balance = self::balanceFor($lockedProduct, $warehouseId, $locationId);
            $quantityBefore = (int) $balance->quantity;
            $valuedBefore = self::valuedQuantity($balance);
            $quantityAfter = $quantityBefore + $quantity;

            $unitCost = self::nullableFloat($options['unit_cost'] ?? null);

            [$valuedAfter, $averageCost] = self::applyIncomingCost(
                $balance,
                $valuedBefore,
                $quantity,
                $unitCost
            );

            $balance->update([
                'quantity' => $quantityAfter,
                'valued_quantity' => $valuedAfter,
                'average_cost' => $averageCost,
            ]);

            $movement = self::createMovement([
                'product_id' => $lockedProduct->id,
                'warehouse_id' => $warehouseId,
                'location_id' => $locationId,
                'movement_type' => $movementType,
                'direction' => self::DIRECTION_IN,
                'quantity' => $quantity,
                'quantity_before' => $quantityBefore,
                'quantity_after' => $quantityAfter,
                'unit_cost' => $unitCost,
                'unit_price' => self::nullableFloat($options['unit_price'] ?? null),
                'user_id' => self::nullableId($options['user_id'] ?? null),
                'reference_type' => $options['reference_type'] ?? null,
                'reference_id' => self::nullableId($options['reference_id'] ?? null),
                'document_number' => $options['document_number'] ?? null,
                'idempotency_key' => $idempotencyKey,
                'notes' => $options['notes'] ?? null,
                'happened_at' => $options['happened_at'] ?? now(),
            ]);

            self::syncProductStock($lockedProduct);

            if ($quantityBefore <= 0 && $quantityAfter > 0) {
                Notification::resolveStockOut($lockedProduct);
            }

            return $movement;
        }, 3);
    }

    public static function recordOut(Product $product, int $warehouseId, int $quantity, array $options = []): self
    {
        if ($quantity <= 0) {
            throw ValidationException::withMessages([
                'quantity' => ['La quantité doit être supérieure à zéro.'],
            ]);
        }

        $movementType = (string) ($options['movement_type'] ?? self::TYPE_EXIT);
        $idempotencyKey = $options['idempotency_key'] ?? null;

        return DB::transaction(function () use ($product, $warehouseId, $quantity, $options, $movementType, $idempotencyKey): self {
            $lockedProduct = Product::whereKey($product->id)->lockForUpdate()->firstOrFail();
            $locationId = self::normalizeLocationId($options['location_id'] ?? null, $warehouseId);

            $existing = self::existingMovement($idempotencyKey);

            if ($existing) {
                self::assertSameOperation($existing, [
                    'product_id' => $lockedProduct->id,
                    'warehouse_id' => $warehouseId,
                    'location_id' => $locationId,
                    'movement_type' => $movementType,
                    'direction' => self::DIRECTION_OUT,
                    'quantity' => $quantity,
                ]);

                return $existing;
            }

            $balance = self::balanceFor($lockedProduct, $warehouseId, $locationId);
            $quantityBefore = (int) $balance->quantity;

            if ($quantityBefore < $quantity) {
                throw ValidationException::withMessages([
                    'quantity' => [
                        'Stock insuffisant pour '.$lockedProduct->name.'. Quantité disponible : '.$quantityBefore.'.',
                    ],
                ]);
            }

            $quantityAfter = $quantityBefore - $quantity;
            $valuedBefore = self::valuedQuantity($balance);
            $valuedAfter = max(0, $valuedBefore - $quantity);
            $averageCost = $valuedAfter > 0 && $balance->average_cost !== null
                ? (float) $balance->average_cost
                : null;

            $balance->update([
                'quantity' => $quantityAfter,
                'valued_quantity' => $valuedAfter,
                'average_cost' => $averageCost,
            ]);

            $movement = self::createMovement([
                'product_id' => $lockedProduct->id,
                'warehouse_id' => $warehouseId,
                'location_id' => $locationId,
                'movement_type' => $movementType,
                'direction' => self::DIRECTION_OUT,
                'quantity' => $quantity,
                'quantity_before' => $quantityBefore,
                'quantity_after' => $quantityAfter,
                'unit_cost' => self::nullableFloat($options['unit_cost'] ?? null),
                'unit_price' => self::nullableFloat($options['unit_price'] ?? null),
                'user_id' => self::nullableId($options['user_id'] ?? null),
                'reference_type' => $options['reference_type'] ?? null,
                'reference_id' => self::nullableId($options['reference_id'] ?? null),
                'document_number' => $options['document_number'] ?? null,
                'idempotency_key' => $idempotencyKey,
                'notes' => $options['notes'] ?? null,
                'happened_at' => $options['happened_at'] ?? now(),
            ]);

            self::syncProductStock($lockedProduct);

            if ($quantityBefore > 0 && $quantityAfter <= 0) {
                Notification::createForStockOut($lockedProduct);
            }

            return $movement;
        }, 3);
    }

    public static function recordTransfer(Product $product, int $fromWarehouseId, int $toWarehouseId, int $quantity, array $options = []): self
    {
        if ($quantity <= 0) {
            throw ValidationException::withMessages([
                'quantity' => ['La quantité doit être supérieure à zéro.'],
            ]);
        }

        $idempotencyKey = $options['idempotency_key'] ?? null;

        return DB::transaction(function () use (
            $product,
            $fromWarehouseId,
            $toWarehouseId,
            $quantity,
            $options,
            $idempotencyKey
        ): self {
            $lockedProduct = Product::whereKey($product->id)->lockForUpdate()->firstOrFail();
            $fromLocationId = self::normalizeLocationId($options['from_location_id'] ?? null, $fromWarehouseId);
            $toLocationId = self::normalizeLocationId($options['to_location_id'] ?? null, $toWarehouseId);

            if ($fromWarehouseId === $toWarehouseId && $fromLocationId === $toLocationId) {
                throw ValidationException::withMessages([
                    'destination_warehouse_id' => ['L’entrepôt de destination doit être différent.'],
                ]);
            }

            $existing = self::existingMovement($idempotencyKey);

            if ($existing) {
                self::assertSameOperation($existing, [
                    'product_id' => $lockedProduct->id,
                    'warehouse_id' => $fromWarehouseId,
                    'location_id' => $fromLocationId,
                    'movement_type' => self::TYPE_TRANSFER_OUT,
                    'direction' => self::DIRECTION_OUT,
                    'quantity' => $quantity,
                ]);

                $existingIn = self::query()
                    ->where('idempotency_key', $idempotencyKey.':in')
                    ->first();

                if (! $existingIn) {
                    self::throwIdempotencyMismatch();
                }

                self::assertSameOperation($existingIn, [
                    'product_id' => $lockedProduct->id,
                    'warehouse_id' => $toWarehouseId,
                    'location_id' => $toLocationId,
                    'movement_type' => self::TYPE_TRANSFER_IN,
                    'direction' => self::DIRECTION_IN,
                    'quantity' => $quantity,
                ]);

                return $existing;
            }

            $fromDescriptor = ['key' => 'from', 'warehouse_id' => $fromWarehouseId, 'location_id' => $fromLocationId];
            $toDescriptor = ['key' => 'to', 'warehouse_id' => $toWarehouseId, 'location_id' => $toLocationId];

            $descriptors = [$fromDescriptor['warehouse_id'], $fromDescriptor['location_id'] ?? 0]
                <= [$toDescriptor['warehouse_id'], $toDescriptor['location_id'] ?? 0]
                ? [$fromDescriptor, $toDescriptor]
                : [$toDescriptor, $fromDescriptor];

            $balances = [];

            foreach ($descriptors as $descriptor) {
                $balances[$descriptor['key']] = self::balanceFor(
                    $lockedProduct,
                    $descriptor['warehouse_id'],
                    $descriptor['location_id']
                );
            }

            $fromBalance = $balances['from'];
            $toBalance = $balances['to'];
            $quantityBeforeOut = (int) $fromBalance->quantity;
            $valuedBeforeOut = self::valuedQuantity($fromBalance);
            $sourceAverageCost = $fromBalance->average_cost === null
                ? null
                : (float) $fromBalance->average_cost;

            if ($quantityBeforeOut < $quantity) {
                throw ValidationException::withMessages([
                    'quantity' => [
                        'Stock insuffisant pour '.$lockedProduct->name.'. Quantité disponible : '.$quantityBeforeOut.'.',
                    ],
                ]);
            }

            $quantityBeforeIn = (int) $toBalance->quantity;
            $valuedBeforeIn = self::valuedQuantity($toBalance);
            $valuedOut = min($valuedBeforeOut, $quantity);
            $valuedAfterOut = $valuedBeforeOut - $valuedOut;
            $valuedAfterIn = $valuedBeforeIn + $valuedOut;
            $quantityAfterOut = $quantityBeforeOut - $quantity;
            $quantityAfterIn = $quantityBeforeIn + $quantity;
            $happenedAt = $options['happened_at'] ?? now();

            $fromBalance->update([
                'quantity' => $quantityAfterOut,
                'valued_quantity' => $valuedAfterOut,
                'average_cost' => $valuedAfterOut > 0 ? $sourceAverageCost : null,
            ]);

            $toAverageCost = $valuedOut > 0 && $sourceAverageCost !== null
                ? self::weightedAverage($valuedBeforeIn, $toBalance->average_cost, $valuedOut, $sourceAverageCost)
                : ($toBalance->average_cost === null ? null : (float) $toBalance->average_cost);

            $toBalance->update([
                'quantity' => $quantityAfterIn,
                'valued_quantity' => $valuedAfterIn,
                'average_cost' => $toAverageCost,
            ]);

            $movementUnitCost = $valuedOut > 0 ? $sourceAverageCost : null;

            $outMovement = self::createMovement([
                'product_id' => $lockedProduct->id,
                'warehouse_id' => $fromWarehouseId,
                'location_id' => $fromLocationId,
                'movement_type' => self::TYPE_TRANSFER_OUT,
                'direction' => self::DIRECTION_OUT,
                'quantity' => $quantity,
                'quantity_before' => $quantityBeforeOut,
                'quantity_after' => $quantityAfterOut,
                'unit_cost' => $movementUnitCost,
                'unit_price' => self::nullableFloat($options['unit_price'] ?? null),
                'user_id' => self::nullableId($options['user_id'] ?? null),
                'reference_type' => $options['reference_type'] ?? 'stock_transfer',
                'reference_id' => self::nullableId($options['reference_id'] ?? null),
                'document_number' => $options['document_number'] ?? null,
                'idempotency_key' => $idempotencyKey,
                'notes' => $options['notes'] ?? null,
                'happened_at' => $happenedAt,
            ]);

            self::createMovement([
                'product_id' => $lockedProduct->id,
                'warehouse_id' => $toWarehouseId,
                'location_id' => $toLocationId,
                'movement_type' => self::TYPE_TRANSFER_IN,
                'direction' => self::DIRECTION_IN,
                'quantity' => $quantity,
                'quantity_before' => $quantityBeforeIn,
                'quantity_after' => $quantityAfterIn,
                'unit_cost' => $movementUnitCost,
                'unit_price' => self::nullableFloat($options['unit_price'] ?? null),
                'user_id' => self::nullableId($options['user_id'] ?? null),
                'reference_type' => $options['reference_type'] ?? 'stock_transfer',
                'reference_id' => self::nullableId($options['reference_id'] ?? null),
                'document_number' => $options['document_number'] ?? null,
                'idempotency_key' => $idempotencyKey !== null ? $idempotencyKey.':in' : null,
                'notes' => $options['notes'] ?? null,
                'happened_at' => $happenedAt,
            ]);

            self::syncProductStock($lockedProduct);

            return $outMovement;
        }, 3);
    }

    public static function recordAdjustment(Product $product, int $warehouseId, string $direction, int $quantity, array $options = []): self
    {
        if (! in_array($direction, [self::DIRECTION_IN, self::DIRECTION_OUT], true)) {
            throw ValidationException::withMessages([
                'direction' => ['Le sens de l’ajustement est invalide.'],
            ]);
        }

        $reason = trim((string) ($options['reason'] ?? ''));

        if ($reason === '') {
            throw ValidationException::withMessages([
                'reason' => ['Le motif de l’ajustement est obligatoire.'],
            ]);
        }

        $idempotencyKey = $options['idempotency_key'] ?? null;

        return DB::transaction(function () use ($product, $warehouseId, $direction, $quantity, $options, $reason, $idempotencyKey): self {
            $locationId = self::normalizeLocationId($options['location_id'] ?? null, $warehouseId);

            if ($idempotencyKey !== null) {
                $existingAdjustment = StockAdjustment::query()
                    ->where('idempotency_key', $idempotencyKey)
                    ->first();

                if ($existingAdjustment) {
                    $movement = self::query()
                        ->where('idempotency_key', 'stock_adjustment:'.$existingAdjustment->id)
                        ->first();

                    if ($movement) {
                        self::assertSameOperation($movement, [
                            'product_id' => $product->id,
                            'warehouse_id' => $warehouseId,
                            'location_id' => $locationId,
                            'movement_type' => $direction === self::DIRECTION_IN
                                ? self::TYPE_ADJUSTMENT_IN
                                : self::TYPE_ADJUSTMENT_OUT,
                            'direction' => $direction,
                            'quantity' => $quantity,
                        ]);

                        return $movement;
                    }
                }
            }

            $adjustment = StockAdjustment::create([
                'product_id' => $product->id,
                'warehouse_id' => $warehouseId,
                'location_id' => $locationId,
                'direction' => $direction,
                'quantity' => $quantity,
                'reason' => $reason,
                'user_id' => self::nullableId($options['user_id'] ?? null),
                'idempotency_key' => $idempotencyKey,
                'notes' => $options['notes'] ?? null,
            ]);

            $movementOptions = [
                'location_id' => $adjustment->location_id,
                'movement_type' => $direction === self::DIRECTION_IN
                    ? self::TYPE_ADJUSTMENT_IN
                    : self::TYPE_ADJUSTMENT_OUT,
                'unit_price' => self::nullableFloat($options['unit_price'] ?? null),
                'user_id' => $adjustment->user_id,
                'reference_type' => 'stock_adjustment',
                'reference_id' => $adjustment->id,
                'document_number' => $options['document_number'] ?? null,
                'idempotency_key' => 'stock_adjustment:'.$adjustment->id,
                'happened_at' => $options['happened_at'] ?? now(),
            ];

            return $direction === self::DIRECTION_IN
                ? self::recordIn($product, $warehouseId, $quantity, $movementOptions)
                : self::recordOut($product, $warehouseId, $quantity, $movementOptions);
        }, 3);
    }

    public static function recordReceptionItem(
        SupplierReception $reception,
        Product $product,
        int $quantity,
        ?float $unitCost,
        array $options = []
    ): SupplierReceptionItem {
        return DB::transaction(function () use ($reception, $product, $quantity, $unitCost, $options): SupplierReceptionItem {
            $item = SupplierReceptionItem::create([
                'supplier_reception_id' => $reception->id,
                'product_id' => $product->id,
                'location_id' => self::normalizeLocationId($options['location_id'] ?? null, (int) $reception->warehouse_id),
                'quantity' => $quantity,
                'unit_cost' => $unitCost,
                'line_total' => $unitCost !== null ? round($unitCost * $quantity, 2) : null,
            ]);

            self::recordIn($product, (int) $reception->warehouse_id, $quantity, [
                'location_id' => $item->location_id,
                'movement_type' => self::TYPE_RECEPTION,
                'unit_cost' => $unitCost,
                'user_id' => $reception->received_by,
                'reference_type' => 'supplier_reception',
                'reference_id' => $reception->id,
                'document_number' => $reception->reference_number,
                'idempotency_key' => $options['idempotency_key'] ?? 'reception_item:'.$item->id,
                'notes' => $reception->notes,
                'happened_at' => $reception->received_at ?? now(),
            ]);

            return $item;
        }, 3);
    }

    private static function existingMovement(?string $idempotencyKey): ?self
    {
        if ($idempotencyKey === null || $idempotencyKey === '') {
            return null;
        }

        return self::query()->where('idempotency_key', $idempotencyKey)->first();
    }

    private static function balanceFor(Product $product, int $warehouseId, ?int $locationId): StockBalance
    {
        $query = StockBalance::query()
            ->where('product_id', $product->id)
            ->where('warehouse_id', $warehouseId);

        if ($locationId === null) {
            $query->whereNull('location_id');
        } else {
            $query->where('location_id', $locationId);
        }

        $balance = $query->lockForUpdate()->first();

        if ($balance) {
            return $balance;
        }

        return StockBalance::create([
            'product_id' => $product->id,
            'warehouse_id' => $warehouseId,
            'location_id' => $locationId,
            'quantity' => 0,
            'valued_quantity' => 0,
            'average_cost' => null,
        ]);
    }

    private static function normalizeLocationId(mixed $locationId, int $warehouseId): ?int
    {
        if ($locationId === null || $locationId === '') {
            return null;
        }

        $location = Location::query()
            ->whereKey((int) $locationId)
            ->where('warehouse_id', $warehouseId)
            ->lockForUpdate()
            ->first();

        if (! $location) {
            throw ValidationException::withMessages([
                'location_id' => ['L’emplacement sélectionné n’appartient pas à cet entrepôt.'],
            ]);
        }

        return (int) $location->id;
    }

    private static function valuedQuantity(StockBalance $balance): int
    {
        return max(0, min((int) $balance->quantity, (int) $balance->valued_quantity));
    }

    private static function applyIncomingCost(StockBalance $balance, int $valuedBefore, int $incomingQuantity, ?float $unitCost): array
    {
        if ($unitCost === null) {
            return [
                $valuedBefore,
                $balance->average_cost === null ? null : (float) $balance->average_cost,
            ];
        }

        return [
            $valuedBefore + $incomingQuantity,
            self::weightedAverage($valuedBefore, $balance->average_cost, $incomingQuantity, $unitCost),
        ];
    }

    private static function weightedAverage(int $valuedBefore, mixed $currentAverage, int $incomingValued, float $incomingAverage): float
    {
        $currentAverage = $currentAverage === null ? null : (float) $currentAverage;
        $valuedAfter = $valuedBefore + $incomingValued;

        if ($valuedBefore <= 0 || $currentAverage === null || $valuedAfter <= 0) {
            return round($incomingAverage, 4);
        }

        return round((($valuedBefore * $currentAverage) + ($incomingValued * $incomingAverage)) / $valuedAfter, 4);
    }

    private static function createMovement(array $attributes): self
    {
        return self::create($attributes);
    }

    public static function assertSameOperation(self $movement, array $expected): void
    {
        foreach ($expected as $field => $value) {
            if ((string) ($movement->getAttribute($field) ?? '') !== (string) ($value ?? '')) {
                self::throwIdempotencyMismatch();
            }
        }
    }

    private static function throwIdempotencyMismatch(): never
    {
        throw ValidationException::withMessages([
            'idempotency_key' => ['Cette clé d’idempotence a déjà été utilisée pour une opération différente.'],
        ]);
    }

    private static function syncProductStock(Product $product): void
    {
        $stock = (int) StockBalance::query()
            ->where('product_id', $product->id)
            ->sum('quantity');

        Product::whereKey($product->id)->update(['stock' => $stock]);
        $product->stock = $stock;
    }

    private static function nullableFloat(mixed $value): ?float
    {
        return $value === null || $value === '' ? null : (float) $value;
    }

    private static function nullableId(mixed $value): ?int
    {
        return $value === null || $value === '' ? null : (int) $value;
    }
}
