<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

class Notification extends Model
{
    public const TYPE_ORDER = 'order';

    public const TYPE_STOCK = 'stock';

    public const TYPE_QUOTE = 'quote';

    public const TYPE_TASK = 'task';

    protected $fillable = [
        'type',
        'title',
        'message',
        'data',
        'reference_type',
        'reference_id',
        'dedupe_key',
        'is_read',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'data' => 'array',
            'is_read' => 'boolean',
            'is_active' => 'boolean',
        ];
    }

    public function scopeUnread(Builder $query): void
    {
        $query->where('is_read', false);
    }

    public function scopeActive(Builder $query): void
    {
        $query->where('is_active', true);
    }

    public function scopeLatestFirst(Builder $query): void
    {
        $query->orderByDesc('created_at')->orderByDesc('id');
    }

    public static function record(
        string $type,
        string $title,
        string $message,
        array $data = [],
        ?string $dedupeKey = null,
        ?string $referenceType = null,
        ?int $referenceId = null
    ): self {
        $attributes = [
            'type' => $type,
            'title' => $title,
            'message' => $message,
            'data' => $data,
            'reference_type' => $referenceType,
            'reference_id' => $referenceId,
            'is_read' => false,
            'is_active' => true,
        ];

        if ($dedupeKey !== null) {
            return static::firstOrCreate(['dedupe_key' => $dedupeKey], $attributes);
        }

        return static::create(array_merge($attributes, ['dedupe_key' => null]));
    }

    public static function createForOrder(Order $order): self
    {
        $customer = trim($order->shipping_name ?: ($order->user?->name ?? 'Client'));
        $number = (string) $order->order_number;
        $total = (float) $order->total;

        return static::record(
            self::TYPE_ORDER,
            'Nouvelle commande web',
            sprintf('de %s · %s · %s DH', $customer, $number, number_format($total, 2, ',', ' ')),
            [
                'customer_name' => $customer,
                'order_number' => $number,
                'total' => $total,
            ],
            'order:'.$order->id,
            'order',
            (int) $order->id
        );
    }

    public static function createForPriceRequest(PriceRequest $priceRequest): self
    {
        $customer = trim($priceRequest->customer_name ?: ($priceRequest->user?->name ?? 'Client'));
        $product = trim($priceRequest->product?->name ?: ($priceRequest->component_name ?: 'Pièce sur mesure'));

        return static::record(
            self::TYPE_QUOTE,
            'Demande de devis :',
            sprintf('%s (%s)', $product, $customer),
            [
                'customer_name' => $customer,
                'product_name' => $product,
                'request_number' => $priceRequest->request_number,
            ],
            'price_request:'.$priceRequest->id,
            'price_request',
            (int) $priceRequest->id
        );
    }

    public static function createForTask(CrmTask $task): self
    {
        return static::record(
            self::TYPE_TASK,
            'Tâche interne :',
            (string) $task->title,
            [
                'title' => (string) $task->title,
                'created_at' => $task->created_at?->toISOString(),
            ],
            'crm_task:'.$task->id,
            'crm_task',
            (int) $task->id
        );
    }

    public static function createForStockOut(Product $product): self
    {
        $brand = trim((string) ($product->brand ?? ''));
        $productName = (string) $product->name;
        $detail = $brand !== '' ? sprintf('%s (%s)', $productName, $brand) : $productName;

        return static::record(
            self::TYPE_STOCK,
            'Rupture de Stock :',
            $detail,
            [
                'product_name' => $productName,
                'brand' => $brand,
            ],
            'stock_out:'.$product->id,
            'product',
            (int) $product->id
        );
    }

    public static function resolveStockOut(Product $product): void
    {
        static::query()
            ->where('type', self::TYPE_STOCK)
            ->where('reference_type', 'product')
            ->where('reference_id', $product->id)
            ->where('is_active', true)
            ->update([
                'is_active' => false,
                'is_read' => true,
                'dedupe_key' => null,
            ]);
    }

    public function toAdminPayload(): array
    {
        $paths = [
            self::TYPE_ORDER => '/admin/commandes',
            self::TYPE_STOCK => '/admin/stock',
            self::TYPE_QUOTE => '/admin/devis',
            self::TYPE_TASK => '/admin/crm',
        ];

        return [
            'id' => $this->id,
            'type' => $this->type,
            'title' => $this->title,
            'detail' => $this->message,
            'data' => $this->data,
            'created_at' => $this->created_at?->toISOString(),
            'is_read' => $this->is_read,
            'unread' => ! $this->is_read,
            'path' => $paths[$this->type] ?? '/admin',
        ];
    }
}
