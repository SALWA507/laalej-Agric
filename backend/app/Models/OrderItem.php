<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class OrderItem extends Model
{
    protected $fillable = [
        'order_id',
        'product_id',
        'product_name',
        'product_reference',
        'quantity',
        'returned_quantity',
        'unit_price',
        'line_total',
    ];

    protected function casts(): array
    {
        return [
            'quantity' => 'integer',
            'returned_quantity' => 'integer',
            'unit_price' => 'decimal:2',
            'line_total' => 'decimal:2',
        ];
    }

    // La commande associée
    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    // Le produit associé
    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
