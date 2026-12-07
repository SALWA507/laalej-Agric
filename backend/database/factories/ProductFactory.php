<?php

namespace Database\Factories;

use App\Models\Product;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * @extends Factory<Product>
 */
class ProductFactory extends Factory
{
    protected $model = Product::class;

    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $name = fake()->unique()->words(3, true);

        return [
            'name' => $name,
            'slug' => Str::slug($name).'-'.fake()->unique()->numberBetween(1, 999999),
            'description' => fake()->sentence(),
            'price' => fake()->randomFloat(2, 50, 5000),
            'stock' => fake()->numberBetween(1, 100),
            'reference' => 'REF-'.fake()->unique()->numerify('######'),
            'brand' => fake()->company(),
            'image' => null,
            'is_active' => true,
        ];
    }
}
