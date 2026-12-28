<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Setting extends Model
{
    protected $fillable = [
        'company_name',
        'rc_number',
        'ice_number',
        'support_phone',
        'free_shipping_threshold',
        'default_warehouse_id',
    ];

    protected function casts(): array
    {
        return [
            'free_shipping_threshold' => 'decimal:2',
            'default_warehouse_id' => 'integer',
        ];
    }

    public function defaultWarehouse(): BelongsTo
    {
        return $this->belongsTo(Warehouse::class, 'default_warehouse_id');
    }

    public static function instance(): self
    {
        return static::query()->firstOrCreate([], [
            'company_name' => null,
            'rc_number' => null,
            'ice_number' => null,
            'support_phone' => null,
            'free_shipping_threshold' => null,
            'default_warehouse_id' => null,
        ]);
    }
}
