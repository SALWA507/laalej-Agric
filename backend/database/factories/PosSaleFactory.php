<?php

namespace Database\Factories;

use App\Models\PosSale;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<PosSale>
 */
class PosSaleFactory extends Factory
{
    protected $model = PosSale::class;

    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $subtotal = fake()->randomFloat(2, 100, 5000);
        $taxAmount = round($subtotal * PosSale::TAX_RATE / 100, 2);

        return [
            'sale_number' => 'CA-'.fake()->unique()->numerify('##########'),
            'idempotency_key' => fake()->unique()->uuid(),
            'cashier_id' => User::factory()->create(['role' => 'admin']),
            'customer_type' => PosSale::CUSTOMER_TYPE_COUNTER,
            'customer_name' => fake()->name(),
            'customer_phone' => fake()->phoneNumber(),
            'subtotal' => $subtotal,
            'tax_rate' => PosSale::TAX_RATE,
            'tax_amount' => $taxAmount,
            'total' => round($subtotal + $taxAmount, 2),
            'payment_method' => PosSale::PAYMENT_METHOD_CASH,
            'payment_status' => 'paid',
            'status' => PosSale::STATUS_COMPLETED,
        ];
    }
}
