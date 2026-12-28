<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;

class Product extends Model
{
    use HasFactory;

    protected $fillable = [
        'name',
        'slug',
        'description',
        'price',
        'discount_percentage',
        'stock',
        'min_stock',
        'reference',
        'brand',
        'subcategory',
        'image',
        'is_active',
        'category_id',
        'supplier_id',
        'model_number',
        'warranty',
        'features',
        'technical_specs',
    ];

    public static function hasMinStockColumn(): bool
    {
        static $supported = null;

        if ($supported === null) {
            $supported = Schema::hasColumn((new static)->getTable(), 'min_stock');
        }

        return $supported;
    }

    protected $appends = ['image_url', 'discounted_price', 'is_on_sale'];

    protected function casts(): array
    {
        return [
            'price' => 'decimal:2',
            'discount_percentage' => 'decimal:2',
            'stock' => 'integer',
            'min_stock' => 'integer',
            'is_active' => 'boolean',
            'features' => 'array',
            'technical_specs' => 'array',
        ];
    }

    protected static function booted(): void
    {
        static::created(function (Product $product): void {
            $stock = (int) $product->stock;

            if ($stock <= 0) {
                return;
            }

            StockMovement::recordIn($product, StockMovement::defaultWarehouseId(), $stock, [
                'movement_type' => StockMovement::TYPE_OPENING_INVENTORY,
                'idempotency_key' => 'product_created:'.$product->id,
                'notes' => 'Stock initial',
            ]);
        });
    }

    // Category
    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    // Supplier
    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class);
    }

    // Cart
    public function cartItems(): HasMany
    {
        return $this->hasMany(CartItem::class);
    }

    // Product images
    public function images(): HasMany
    {
        return $this->hasMany(ProductImage::class)
            ->orderBy('sort_order');
    }

    // Product services
    public function services(): HasMany
    {
        return $this->hasMany(ProductService::class)
            ->orderBy('sort_order');
    }

    // Product attributes
    public function attributes(): HasMany
    {
        return $this->hasMany(ProductAttribute::class)
            ->orderBy('sort_order');
    }

    // Shipping information
    public function shipping(): HasOne
    {
        return $this->hasOne(ProductShipping::class);
    }

    // Customization options
    public function customizations(): HasMany
    {
        return $this->hasMany(ProductCustomization::class)
            ->orderBy('sort_order');
    }

    // Product variants
    public function variants(): HasMany
    {
        return $this->hasMany(ProductVariant::class)
            ->orderBy('sort_order');
    }

    // Price requests
    public function priceRequests(): HasMany
    {
        return $this->hasMany(PriceRequest::class);
    }

    // Product reviews
    public function reviews(): HasMany
    {
        return $this->hasMany(ProductReview::class);
    }

    // Detailed description sections
    public function descriptionSections(): HasMany
    {
        return $this->hasMany(ProductDescriptionSection::class)
            ->orderBy('sort_order');
    }

    public function stockBalances(): HasMany
    {
        return $this->hasMany(StockBalance::class);
    }

    public function stockMovements(): HasMany
    {
        return $this->hasMany(StockMovement::class);
    }

    public function stockAdjustments(): HasMany
    {
        return $this->hasMany(StockAdjustment::class);
    }

    public function supplierReceptionItems(): HasMany
    {
        return $this->hasMany(SupplierReceptionItem::class);
    }

    // Main product image URL
    public function getImageUrlAttribute(): ?string
    {
        if (! $this->image) {
            return null;
        }

        if (str_starts_with($this->image, 'http://') || str_starts_with($this->image, 'https://') || str_starts_with($this->image, '/')) {
            return $this->image;
        }

        return Storage::disk('public')->url($this->image);
    }

    public function getDiscountedPriceAttribute(): float
    {
        $price = (float) $this->price;
        $discount = max(0, min(100, (float) ($this->discount_percentage ?? 0)));

        return round($price - ($price * $discount / 100), 2);
    }
     public function getIsOnSaleAttribute(): bool
    {
        return (float) $this->discount_percentage > 0;
    }
}
