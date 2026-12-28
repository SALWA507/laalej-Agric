<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class StockBalance extends Model
{
    protected $fillable = [
        'product_id',
        'warehouse_id',
        'location_id',
        'quantity',
        'valued_quantity',
        'average_cost',
    ];

    protected function casts(): array
    {
        return [
            'quantity' => 'integer',
            'valued_quantity' => 'integer',
            'average_cost' => 'decimal:4',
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
}
