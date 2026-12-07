<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Equipment extends Model
{
    protected $table = 'equipments';

    protected $fillable = [
        'user_id',
        'type',
        'name',
        'brand',
        'model',
        'year',
        'engine',
        'horsepower',
        'chassis_reference',
        'description',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
