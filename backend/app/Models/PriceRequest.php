<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Storage;

class PriceRequest extends Model
{
    use HasFactory;

    public const STATUS_PENDING = 'pending';

    public const STATUS_PROCESSING = 'processing';

    public const STATUS_QUOTED = 'quoted';

    public const STATUS_ACCEPTED = 'accepted';

    public const STATUS_REJECTED = 'rejected';

    public const STATUS_EXPIRED = 'expired';

    public const STATUSES = [
        self::STATUS_PENDING,
        self::STATUS_PROCESSING,
        self::STATUS_QUOTED,
        self::STATUS_ACCEPTED,
        self::STATUS_REJECTED,
        self::STATUS_EXPIRED,
    ];

    public const ADMIN_STATUSES = [
        self::STATUS_PENDING,
        self::STATUS_PROCESSING,
        self::STATUS_QUOTED,
        self::STATUS_EXPIRED,
    ];

    public const CLIENT_DECISIONS = [
        self::STATUS_ACCEPTED,
        self::STATUS_REJECTED,
    ];

    protected $fillable = [
        'user_id',
        'request_number',
        'product_id',
        'product_variant_id',
        'quantity',
        'unit_price',
        'subtotal',
        'status',
        'notes',
        'customer_name',
        'company_name',
        'phone',
        'email',
        'region',
        'city',
        'address',
        'component_name',
        'machine_name',
        'description',
        'attachment_path',
        'quote_number',
        'quoted_amount',
        'advisor_name',
        'valid_until',
        'quoted_at',
        'quote_notes',
        'delivery_time',
        'payment_terms',
        'admin_comment',
        'client_response_at',
        'client_response_notes',
    ];

    protected $appends = ['attachment_url'];

    protected function casts(): array
    {
        return [
            'quantity' => 'integer',
            'unit_price' => 'decimal:2',
            'subtotal' => 'decimal:2',
            'quoted_amount' => 'decimal:2',
            'valid_until' => 'date',
            'quoted_at' => 'datetime',
            'client_response_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (PriceRequest $priceRequest): void {
            if ($priceRequest->request_number) {
                return;
            }

            $sequence = (int) (static::max('id') + 1);

            do {
                $number = 'DEV-'.str_pad((string) $sequence, 3, '0', STR_PAD_LEFT);
                $sequence++;
            } while (static::where('request_number', $number)->exists());

            $priceRequest->request_number = $number;
        });
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function productVariant(): BelongsTo
    {
        return $this->belongsTo(ProductVariant::class);
    }

    public function getAttachmentUrlAttribute(): ?string
    {
        return $this->attachment_path
            ? Storage::disk('public')->url($this->attachment_path)
            : null;
    }
}
