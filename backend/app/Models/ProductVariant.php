<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ProductVariant extends Model
{
    use HasFactory;

    protected $fillable = [
        'product_id',
        'name',
        'value',
        'model_number',
        'is_active',
        'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
            'sort_order' => 'integer',
        ];
    }

    // المنتوج المرتبط بهذا النوع
    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    // الأثمنة حسب الكمية
    public function priceTiers(): HasMany
    {
        return $this->hasMany(VariantPriceTier::class);
    }
}
