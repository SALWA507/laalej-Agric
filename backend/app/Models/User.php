<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

#[Fillable([
    'name',
    'first_name',
    'last_name',
    'phone',
    'email',
    'password',
    'role',
    'company_name',
    'tax_id',
    'city',
])]
#[Hidden(['password', 'remember_token'])]
class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable;

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
        ];
    }

    // Les articles du panier
    public function cartItems(): HasMany
    {
        return $this->hasMany(CartItem::class);
    }

    // Les commandes
    public function orders(): HasMany
    {
        return $this->hasMany(Order::class);
    }

    // Les demandes de prix
    public function priceRequests(): HasMany
    {
        return $this->hasMany(PriceRequest::class);
    }

    // Les équipements agricoles du client
    public function equipments(): HasMany
    {
        return $this->hasMany(Equipment::class);
    }

    // Adresses de livraison du client
    public function addresses(): HasMany
    {
        return $this->hasMany(Address::class);
    }

    public function posSalesAsCashier(): HasMany
    {
        return $this->hasMany(PosSale::class, 'cashier_id');
    }

    public function posSalesAsCustomer(): HasMany
    {
        return $this->hasMany(PosSale::class, 'customer_id');
    }

    public function stockMovements(): HasMany
    {
        return $this->hasMany(StockMovement::class);
    }

    public function stockAdjustments(): HasMany
    {
        return $this->hasMany(StockAdjustment::class);
    }

    public function supplierReceptions(): HasMany
    {
        return $this->hasMany(SupplierReception::class, 'received_by');
    }
}
