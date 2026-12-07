<?php

namespace Database\Factories;

use App\Models\PosSale;
use App\Models\PosSaleItem;
use App\Models\Product;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<PosSaleItem>
 */
class PosSaleItemFactory extends Factory
{
    protected $model = PosSaleItem::class;

    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $quantity = fake()->numberBetween(1, 5);
        $unitPrice = fake()->randomFloat(2, 50, 1000);

        return [
            'pos_sale_id' => PosSale::factory(),
            'product_id' => Product::factory(),
            'product_name' => fake()->words(3, true),
            'product_reference' => 'REF-'.fake()->unique()->numerify('######'),
            'quantity' => $quantity,
            'unit_price' => $unitPrice,
            'line_total' => round($unitPrice * $quantity, 2),
        ];
    }
}
