<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class PosSale extends Model
{
    use HasFactory;

    public const STATUS_COMPLETED = 'completed';

    public const STATUS_CANCELLED = 'cancelled';

    public const STATUSES = [
        self::STATUS_COMPLETED,
        self::STATUS_CANCELLED,
    ];

    public const PAYMENT_METHOD_CASH = 'cash';

    public const PAYMENT_METHOD_CARD = 'card';

    public const PAYMENT_METHOD_TRANSFER = 'transfer';

    public const PAYMENT_METHODS = [
        self::PAYMENT_METHOD_CASH,
        self::PAYMENT_METHOD_CARD,
        self::PAYMENT_METHOD_TRANSFER,
    ];

    public const CUSTOMER_TYPE_REGISTERED = 'registered';

    public const CUSTOMER_TYPE_COUNTER = 'counter';

    public const CUSTOMER_TYPES = [
        self::CUSTOMER_TYPE_REGISTERED,
        self::CUSTOMER_TYPE_COUNTER,
    ];

    public const TAX_RATE = 20;

    protected $fillable = [
        'sale_number',
        'idempotency_key',
        'cashier_id',
        'customer_id',
        'customer_type',
        'customer_name',
        'customer_phone',
        'subtotal',
        'tax_rate',
        'tax_amount',
        'total',
        'payment_method',
        'payment_status',
        'status',
        'notes',
    ];

    protected function casts(): array
    {
        return [
            'subtotal' => 'decimal:2',
            'tax_rate' => 'decimal:2',
            'tax_amount' => 'decimal:2',
            'total' => 'decimal:2',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (PosSale $sale): void {
            if ($sale->sale_number) {
                return;
            }

            $sale->sale_number = 'CA-'.now(config('app.store_timezone'))->format('Ymd').'-'.Str::upper(Str::random(6));
        });
    }

    public function cashier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'cashier_id');
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'customer_id');
    }

    public function items(): HasMany
    {
        return $this->hasMany(PosSaleItem::class);
    }
}
