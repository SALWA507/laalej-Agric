<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class CrmOpportunity extends Model
{
    use HasFactory;

    public const STAGE_PROSPECT = 'prospect';

    public const STAGE_QUOTE_SENT = 'quote_sent';

    public const STAGE_NEGOTIATION = 'negotiation';

    public const STAGE_WON = 'won';

    public const STAGE_LOST = 'lost';

    protected $fillable = [
        'customer_id', 'assigned_to', 'created_by', 'title', 'description',
        'customer_type', 'company_name', 'contact_name', 'city', 'stage',
        'estimated_amount', 'products_interest', 'follow_up_date', 'closed_at', 'last_note',
    ];

    protected function casts(): array
    {
        return [
            'estimated_amount' => 'decimal:2',
            'follow_up_date' => 'date',
            'closed_at' => 'date',
        ];
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'customer_id');
    }

    public function assignee(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_to');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function activities(): HasMany
    {
        return $this->hasMany(CrmActivity::class, 'opportunity_id');
    }
}
