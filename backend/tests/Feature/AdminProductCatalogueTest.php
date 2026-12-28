<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Product;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminProductCatalogueTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_catalogue_returns_filtered_products_with_stock_and_promotion(): void
    {
        $category = Category::query()->create([
            'name' => 'Travail du sol',
            'slug' => 'travail-du-sol',
        ]);
        $matchingProduct = Product::factory()->create([
            'name' => 'Charrue réversible',
            'reference' => 'REF-CHARRUE-001',
            'brand' => 'Kubota',
            'category_id' => $category->id,
            'price' => 200,
            'discount_percentage' => 25,
            'stock' => 4,
            'is_active' => false,
        ]);
        Product::factory()->create([
            'name' => 'Autre produit',
            'reference' => 'REF-AUTRE-001',
            'brand' => 'Autre marque',
            'price' => 100,
            'stock' => 20,
        ]);

        Sanctum::actingAs(User::factory()->create(['role' => 'admin']));

        $response = $this->getJson(
            '/api/admin/products?search=Charrue&brand=Kubota&category_id='
            .$category->id
            .'&status=low_stock&per_page=10'
        );

        $response->assertOk()
            ->assertJsonPath('summary.total_products', 2)
            ->assertJsonPath('summary.active_products', 1)
            ->assertJsonPath('summary.inactive_products', 1)
            ->assertJsonPath('summary.low_stock_products', 1)
            ->assertJsonPath('data.total', 1)
            ->assertJsonPath('data.data.0.id', $matchingProduct->id)
            ->assertJsonPath('data.data.0.name', 'Charrue réversible')
            ->assertJsonPath('data.data.0.stock_status', 'low_stock')
            ->assertJsonPath('data.data.0.is_active', false)
            ->assertJsonPath('data.data.0.category.name', 'Travail du sol');

        $this->assertContains('Kubota', $response->json('filters.brands'));
        $this->assertSame(4, $response->json('data.data.0.stock'));
        $this->assertSame(150.0, (float) $response->json('data.data.0.discounted_price'));
        $this->assertSame(25.0, (float) $response->json('data.data.0.discount_percentage'));
        $this->assertSame('CAS', $response->json('data.data.0.stock_locations.0.warehouse_code'));
        $this->assertSame(4, $response->json('data.data.0.stock_locations.0.quantity'));
    }

    public function test_stock_overview_reports_all_products_separately_from_references(): void
    {
        Product::factory()->count(2)->create();
        Product::factory()->create(['reference' => null]);

        Sanctum::actingAs(User::factory()->create(['role' => 'admin']));

        $this->getJson('/api/admin/stock/overview')
            ->assertOk()
            ->assertJsonPath('data.stats.products_count', 3)
            ->assertJsonPath('data.stats.references_count', 2);
    }

    public function test_admin_catalogue_forbids_non_admin_users(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => 'client']));

        $this->getJson('/api/admin/products')->assertForbidden();
    }

    public function test_admin_catalogue_requires_authentication(): void
    {
        $this->getJson('/api/admin/products')->assertUnauthorized();
    }
}
