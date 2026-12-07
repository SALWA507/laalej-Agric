<?php

namespace Tests\Feature;

use App\Models\PosSale;
use App\Models\Product;
use App\Models\StockMovement;
use App\Models\User;
use App\Models\Warehouse;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminPosSaleTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_can_check_out_a_counter_sale_and_decrement_stock(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $product = Product::factory()->create([
            'name' => 'Pneu agricole de test',
            'price' => 100,
            'stock' => 10,
        ]);

        Sanctum::actingAs($admin);

        $response = $this->postJson('/api/admin/pos-sales', [
            'items' => [
                ['product_id' => $product->id, 'quantity' => 2],
            ],
            'payment_method' => 'cash',
            'customer_name' => 'Client comptoir test',
            'idempotency_key' => 'pos-test-counter-sale',
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.subtotal', '200.00')
            ->assertJsonPath('data.tax_amount', '40.00')
            ->assertJsonPath('data.total', '240.00')
            ->assertJsonPath('data.payment_method', 'cash')
            ->assertJsonPath('data.customer_type', 'counter')
            ->assertJsonPath('data.cashier_id', $admin->id)
            ->assertJsonPath('replayed', false);

        $this->assertStringStartsWith('CA-', $response->json('data.sale_number'));
        $this->assertSame(8, $product->fresh()->stock);
        $this->assertDatabaseHas('pos_sale_items', [
            'pos_sale_id' => $response->json('data.id'),
            'product_id' => $product->id,
            'quantity' => 2,
            'unit_price' => '100.00',
            'line_total' => '200.00',
        ]);
    }

    public function test_checkout_rejects_insufficient_stock_without_creating_a_sale(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $product = Product::factory()->create([
            'price' => 100,
            'stock' => 1,
        ]);

        Sanctum::actingAs($admin);

        $response = $this->postJson('/api/admin/pos-sales', [
            'items' => [
                ['product_id' => $product->id, 'quantity' => 2],
            ],
            'payment_method' => 'card',
            'idempotency_key' => 'pos-test-insufficient-stock',
        ]);

        $response->assertUnprocessable()->assertJsonValidationErrors('items');
        $this->assertStringContainsString(
            'Quantité disponible : 1',
            $response->json('errors.items.0')
        );

        $this->assertDatabaseCount('pos_sales', 0);
        $this->assertSame(1, $product->fresh()->stock);
    }

    public function test_checkout_uses_default_warehouse_balance_and_returns_clear_message(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $product = Product::factory()->create([
            'name' => 'Pneu multi-entrepôt',
            'price' => 100,
            'stock' => 10,
        ]);
        $defaultWarehouseId = (int) Warehouse::query()
            ->where('is_default', true)
            ->value('id');
        $meknesId = (int) Warehouse::query()->where('code', 'MEK')->value('id');

        StockMovement::recordTransfer($product, $defaultWarehouseId, $meknesId, 8, [
            'idempotency_key' => 'pos-multi-warehouse-transfer',
        ]);

        Sanctum::actingAs($admin);

        $response = $this->postJson('/api/admin/pos-sales', [
            'items' => [
                ['product_id' => $product->id, 'quantity' => 3],
            ],
            'payment_method' => 'cash',
            'idempotency_key' => 'pos-multi-warehouse-sale',
        ]);

        $response->assertUnprocessable()->assertJsonValidationErrors('items');
        $this->assertStringContainsString(
            'Quantité disponible : 2',
            $response->json('errors.items.0')
        );

        $this->assertDatabaseCount('pos_sales', 0);
        $this->assertSame(10, $product->fresh()->stock);
        $this->assertSame(2, StockMovement::availableQuantity($product, $defaultWarehouseId));
    }

    public function test_same_idempotency_key_does_not_charge_twice(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $product = Product::factory()->create([
            'price' => 100,
            'stock' => 10,
        ]);

        Sanctum::actingAs($admin);

        $payload = [
            'items' => [
                ['product_id' => $product->id, 'quantity' => 3],
            ],
            'payment_method' => 'transfer',
            'idempotency_key' => 'pos-test-idempotency',
        ];

        $firstResponse = $this->postJson('/api/admin/pos-sales', $payload);
        $secondResponse = $this->postJson('/api/admin/pos-sales', $payload);

        $firstResponse->assertCreated();
        $secondResponse->assertOk()
            ->assertJsonPath('replayed', true)
            ->assertJsonPath('data.id', $firstResponse->json('data.id'));

        $this->assertDatabaseCount('pos_sales', 1);
        $this->assertSame(7, $product->fresh()->stock);
    }

    public function test_admin_can_attach_an_existing_customer_to_a_sale(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $customer = User::factory()->create([
            'role' => 'client',
            'name' => 'Agriculteur Test',
            'company_name' => 'Ferme Test',
            'phone' => '0600000000',
        ]);
        $product = Product::factory()->create([
            'price' => 50,
            'stock' => 5,
        ]);

        Sanctum::actingAs($admin);

        $response = $this->postJson('/api/admin/pos-sales', [
            'items' => [
                ['product_id' => $product->id, 'quantity' => 1],
            ],
            'customer_id' => $customer->id,
            'payment_method' => 'cash',
            'idempotency_key' => 'pos-test-registered-customer',
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.customer_id', $customer->id)
            ->assertJsonPath('data.customer_type', 'registered')
            ->assertJsonPath('data.customer_name', 'Ferme Test');
    }

    public function test_checkout_validates_payload(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $product = Product::factory()->create([
            'price' => 100,
            'stock' => 10,
        ]);

        Sanctum::actingAs($admin);

        $this->postJson('/api/admin/pos-sales', [
            'items' => [
                ['product_id' => $product->id, 'quantity' => 0],
            ],
            'payment_method' => 'cheque',
        ])->assertUnprocessable()->assertJsonValidationErrors([
            'items.0.quantity',
            'payment_method',
            'idempotency_key',
        ]);
    }

    public function test_non_admin_cannot_check_out_a_sale(): void
    {
        $client = User::factory()->create(['role' => 'client']);
        $product = Product::factory()->create([
            'price' => 100,
            'stock' => 10,
        ]);

        Sanctum::actingAs($client);

        $this->postJson('/api/admin/pos-sales', [
            'items' => [
                ['product_id' => $product->id, 'quantity' => 1],
            ],
            'payment_method' => 'cash',
            'idempotency_key' => 'pos-test-forbidden',
        ])->assertForbidden();

        $this->assertDatabaseCount('pos_sales', 0);
        $this->assertSame(10, $product->fresh()->stock);
    }

    public function test_summary_uses_store_timezone_excludes_cancelled_sales_and_counts_low_stock(): void
    {
        $admin = User::factory()->create(['role' => 'admin']);
        $storeTimezone = config('app.store_timezone');
        $storeNow = CarbonImmutable::now($storeTimezone);

        $todaySale = PosSale::factory()->create(['total' => 1200]);
        $todaySale->forceFill([
            'created_at' => $storeNow->setTime(10, 0)->utc(),
        ])->save();

        $cancelledSale = PosSale::factory()->create([
            'total' => 9999,
            'status' => PosSale::STATUS_CANCELLED,
        ]);
        $cancelledSale->forceFill([
            'created_at' => $storeNow->setTime(11, 0)->utc(),
        ])->save();

        $yesterdaySale = PosSale::factory()->create(['total' => 8888]);
        $yesterdaySale->forceFill([
            'created_at' => $storeNow->subDay()->setTime(23, 30)->utc(),
        ])->save();

        Product::factory()->create(['stock' => 10, 'is_active' => true]);
        Product::factory()->create(['stock' => 9, 'is_active' => true]);
        Product::factory()->create(['stock' => 11, 'is_active' => true]);
        Product::factory()->create(['stock' => 5, 'is_active' => false]);

        Sanctum::actingAs($admin);

        $this->getJson('/api/admin/pos-sales?per_page=1')
            ->assertOk()
            ->assertJsonPath('summary.today_count', 1)
            ->assertJsonPath('summary.today_total', 1200)
            ->assertJsonPath('summary.low_stock_count', 2);
    }
}
