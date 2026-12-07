<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProductShipping extends Model
{
    use HasFactory;

    protected $table = 'product_shipping';

    protected $fillable = [
        'product_id',
        'sales_unit',
        'minimum_quantity',
        'packaging_type',
        'packaging_description',
        'preparation_time_days',
        'delivery_information',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'minimum_quantity' => 'integer',
            'preparation_time_days' => 'integer',
            'is_active' => 'boolean',
        ];
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
