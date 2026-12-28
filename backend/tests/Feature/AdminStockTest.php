<?php

namespace Tests\Feature;

use App\Models\CartItem;
use App\Models\Location;
use App\Models\Product;
use App\Models\StockBalance;
use App\Models\StockMovement;
use App\Models\Supplier;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminStockTest extends TestCase
{
    use RefreshDatabase;

    public function test_backfill_reconstructs_balances_warehouses_and_historical_movements(): void
    {
        $user = User::factory()->create(['role' => 'client']);
        $productId = $this->rawProduct('Tracteur historique', 12);

        $orderId = DB::table('orders')->insertGetId([
            'user_id' => $user->id,
            'order_number' => 'LA-BACK001',
            'status' => 'pending',
            'subtotal' => 300,
            'shipping_cost' => 0,
            'total' => 300,
            'shipping_name' => 'Client Test',
            'shipping_phone' => '0600000001',
            'shipping_address' => 'Adresse test',
            'shipping_city' => 'Casablanca',
            'payment_method' => 'cash_on_delivery',
            'payment_status' => 'pending',
            'created_at' => '2026-10-01 10:00:00',
            'updated_at' => '2026-10-01 10:00:00',
        ]);

        $orderItemId = DB::table('order_items')->insertGetId([
            'order_id' => $orderId,
            'product_id' => $productId,
            'product_name' => 'Tracteur historique',
            'product_reference' => 'REF-BACK001',
            'quantity' => 3,
            'unit_price' => 100,
            'line_total' => 300,
            'created_at' => '2026-10-01 10:00:00',
            'updated_at' => '2026-10-01 10:00:00',
        ]);

        $cancelledOrderId = DB::table('orders')->insertGetId([
            'user_id' => $user->id,
            'order_number' => 'LA-BACK002',
            'status' => 'cancelled',
            'subtotal' => 200,
            'shipping_cost' => 0,
            'total' => 200,
            'shipping_name' => 'Client Test',
            'shipping_phone' => '0600000001',
            'shipping_address' => 'Adresse test',
            'shipping_city' => 'Casablanca',
            'payment_method' => 'bank_transfer',
            'payment_status' => 'pending',
            'created_at' => '2026-10-02 10:00:00',
            'updated_at' => '2026-10-03 10:00:00',
        ]);

        $cancelledItemId = DB::table('order_items')->insertGetId([
            'order_id' => $cancelledOrderId,
            'product_id' => $productId,
            'product_name' => 'Tracteur historique',
            'product_reference' => 'REF-BACK001',
            'quantity' => 2,
            'unit_price' => 100,
            'line_total' => 200,
            'created_at' => '2026-10-02 10:00:00',
            'updated_at' => '2026-10-02 10:00:00',
        ]);

        $saleId = DB::table('pos_sales')->insertGetId([
            'sale_number' => 'CA-BACK001',
            'idempotency_key' => 'pos-backfill-test',
            'cashier_id' => $user->id,
            'customer_type' => 'counter',
            'customer_name' => 'Client comptoir',
            'subtotal' => 100,
            'tax_rate' => 20,
            'tax_amount' => 20,
            'total' => 120,
            'payment_method' => 'cash',
            'payment_status' => 'paid',
            'status' => 'completed',
            'created_at' => '2026-10-04 10:00:00',
            'updated_at' => '2026-10-04 10:00:00',
        ]);

        $posItemId = DB::table('pos_sale_items')->insertGetId([
            'pos_sale_id' => $saleId,
            'product_id' => $productId,
            'product_name' => 'Tracteur historique',
            'product_reference' => 'REF-BACK001',
            'quantity' => 1,
            'unit_price' => 100,
            'line_total' => 100,
            'created_at' => '2026-10-04 10:00:00',
            'updated_at' => '2026-10-04 10:00:00',
        ]);

        $this->runBackfill();

        $this->assertDatabaseHas('warehouses', [
            'name' => 'Casablanca',
            'code' => 'CAS',
            'is_default' => 1,
        ]);
        $this->assertDatabaseHas('warehouses', [
            'name' => 'Meknès',
            'code' => 'MEK',
            'is_default' => 0,
        ]);
        $this->assertDatabaseHas('stock_balances', [
            'product_id' => $productId,
            'warehouse_id' => $this->defaultWarehouseId(),
            'location_id' => null,
            'quantity' => 12,
            'valued_quantity' => 0,
            'average_cost' => null,
        ]);
        $this->assertDatabaseHas('stock_movements', [
            'idempotency_key' => 'backfill:opening_inventory:'.$productId,
            'quantity' => 16,
            'quantity_before' => 0,
            'quantity_after' => 16,
        ]);
        $this->assertDatabaseHas('stock_movements', [
            'idempotency_key' => 'backfill:order:'.$orderItemId,
            'document_number' => 'LA-BACK001',
            'unit_price' => '100.00',
            'quantity_after' => 13,
        ]);
        $this->assertDatabaseHas('stock_movements', [
            'idempotency_key' => 'backfill:order:'.$cancelledItemId,
            'quantity' => 2,
            'direction' => 'out',
        ]);
        $this->assertDatabaseHas('stock_movements', [
            'idempotency_key' => 'backfill:order_cancellation:'.$cancelledItemId,
            'quantity' => 2,
            'direction' => 'in',
            'quantity_after' => 13,
        ]);
        $this->assertDatabaseHas('stock_movements', [
            'idempotency_key' => 'backfill:pos_sale:'.$posItemId,
            'document_number' => 'CA-BACK001',
            'user_id' => $user->id,
            'quantity_after' => 12,
        ]);

        $this->assertSame(5, DB::table('stock_movements')->where('product_id', $productId)->count());
    }

    public function test_backfill_counts_each_order_item_of_same_product_with_failed_payment(): void
    {
        $user = User::factory()->create(['role' => 'client']);
        $productId = $this->rawProduct('Produit lignes dupliquées', 7);

        $orderId = DB::table('orders')->insertGetId([
            'user_id' => $user->id,
            'order_number' => 'LA-DUP001',
            'status' => 'processing',
            'subtotal' => 500,
            'shipping_cost' => 0,
            'total' => 500,
            'shipping_name' => 'Client Test',
            'shipping_phone' => '0600000003',
            'shipping_address' => 'Adresse test',
            'shipping_city' => 'Casablanca',
            'payment_method' => 'bank_transfer',
            'payment_status' => 'failed',
            'created_at' => '2026-10-05 10:00:00',
            'updated_at' => '2026-10-05 10:00:00',
        ]);

        $firstItemId = DB::table('order_items')->insertGetId([
            'order_id' => $orderId,
            'product_id' => $productId,
            'product_name' => 'Produit lignes dupliquées',
            'product_reference' => 'REF-DUP001',
            'quantity' => 2,
            'unit_price' => 100,
            'line_total' => 200,
            'created_at' => '2026-10-05 10:00:00',
            'updated_at' => '2026-10-05 10:00:00',
        ]);

        $secondItemId = DB::table('order_items')->insertGetId([
            'order_id' => $orderId,
            'product_id' => $productId,
            'product_name' => 'Produit lignes dupliquées',
            'product_reference' => 'REF-DUP001',
            'quantity' => 3,
            'unit_price' => 100,
            'line_total' => 300,
            'created_at' => '2026-10-05 10:00:01',
            'updated_at' => '2026-10-05 10:00:01',
        ]);

        $this->runBackfill();

        $this->assertDatabaseHas('stock_balances', [
            'product_id' => $productId,
            'warehouse_id' => $this->defaultWarehouseId(),
            'location_id' => null,
            'quantity' => 7,
        ]);
        $this->assertDatabaseHas('stock_movements', [
            'idempotency_key' => 'backfill:opening_inventory:'.$productId,
            'quantity' => 12,
            'quantity_before' => 0,
            'quantity_after' => 12,
        ]);
        $this->assertDatabaseHas('stock_movements', [
            'idempotency_key' => 'backfill:order:'.$firstItemId,
            'reference_id' => $orderId,
            'quantity' => 2,
            'quantity_before' => 12,
            'quantity_after' => 10,
        ]);
        $this->assertDatabaseHas('stock_movements', [
            'idempotency_key' => 'backfill:order:'.$secondItemId,
            'reference_id' => $orderId,
            'quantity' => 3,
            'quantity_before' => 10,
            'quantity_after' => 7,
        ]);
        $this->assertSame(3, DB::table('stock_movements')->where('product_id', $productId)->count());
        $this->assertSame(7, (int) DB::table('products')->where('id', $productId)->value('stock'));
    }

    public function test_backfill_is_idempotent_when_stock_tables_are_already_populated(): void
    {
        $productId = $this->rawProduct('Produit backfill rejoué', 9);

        $this->runBackfill();

        $firstBalanceCount = DB::table('stock_balances')->count();
        $firstMovementCount = DB::table('stock_movements')->count();
        $firstMovementUnits = (int) DB::table('stock_movements')->sum('quantity');

        $this->runBackfill();

        $this->assertSame($firstBalanceCount, DB::table('stock_balances')->count());
        $this->assertSame($firstMovementCount, DB::table('stock_movements')->count());
        $this->assertSame($firstMovementUnits, (int) DB::table('stock_movements')->sum('quantity'));
        $this->assertSame(9, (int) DB::table('products')->where('id', $productId)->value('stock'));
    }

    public function test_backfill_never_overwrites_existing_stock_data(): void
    {
        $product = Product::factory()->create([
            'name' => 'Produit déjà soldé',
            'stock' => 6,
        ]);

        $this->assertDatabaseHas('stock_movements', [
            'product_id' => $product->id,
            'idempotency_key' => 'product_created:'.$product->id,
        ]);

        $this->runBackfill();

        $this->assertDatabaseMissing('stock_movements', [
            'idempotency_key' => 'backfill:opening_inventory:'.$product->id,
        ]);
        $this->assertSame(6, (int) $product->fresh()->stock);
        $this->assertSame(6, (int) StockBalance::query()->where('product_id', $product->id)->sum('quantity'));
    }

    public function test_overview_returns_expected_stock_dashboard_contract(): void
    {
        $product = Product::factory()->create([
            'name' => 'Produit tableau de bord',
            'reference' => 'REF-OVERVIEW',
            'brand' => 'Marque Overview',
            'price' => 100,
            'stock' => 5,
        ]);

        Sanctum::actingAs($this->admin());

        $response = $this->getJson('/api/admin/stock/overview')
            ->assertOk()
            ->assertJsonPath('message', 'Vue générale des stocks.')
            ->assertJsonPath('data.stats.total_units', 5)
            ->assertJsonPath('data.stats.low_stock_count', 1)
            ->assertJsonPath('data.stats.out_of_stock_count', 0)
            ->assertJsonPath('data.stats.warehouse_count', 2)
            ->assertJsonPath('data.warehouses.0.name', 'Casablanca')
            ->assertJsonCount(30, 'data.monthly_chart');

        $this->assertEqualsWithDelta(500.0, $response->json('data.stats.sale_value'), 0.01);
        $this->assertGreaterThanOrEqual(1, $response->json('data.stats.movements_this_month'));
        $this->assertContains('Marque Overview', $response->json('data.brands'));
        $this->assertSame($product->id, $response->json('data.low_stock.0.id'));
    }

    public function test_products_endpoint_filters_balances_and_computes_values(): void
    {
        $casablancaId = $this->defaultWarehouseId();
        $meknesId = (int) Warehouse::query()->where('code', 'MEK')->value('id');

        Product::factory()->create([
            'name' => 'Produit filtrable',
            'brand' => 'Marque Filtre',
            'reference' => 'REF-FILTRE',
            'price' => 100,
            'stock' => 20,
        ]);
        Product::factory()->create([
            'name' => 'Autre produit',
            'brand' => 'Autre marque',
            'reference' => 'REF-AUTRE',
            'price' => 10,
            'stock' => 3,
        ]);

        Sanctum::actingAs($this->admin());

        $this->getJson('/api/admin/stock/products?search=filtrable&warehouse_id='.$casablancaId)
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.product.name', 'Produit filtrable')
            ->assertJsonPath('data.0.quantity', 20)
            ->assertJsonPath('data.0.sale_value', 2000)
            ->assertJsonPath('data.0.status', 'in_stock')
            ->assertJsonPath('data.0.pump', null);

        $this->getJson('/api/admin/stock/products?status=low_stock')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.product.reference', 'REF-AUTRE')
            ->assertJsonPath('data.0.status', 'low_stock');

        $this->assertNull($this->getJson('/api/admin/stock/products?search=filtrable')
            ->json('data.0.purchase_value'));
    }

    public function test_products_endpoint_lists_zero_stock_product_without_balance(): void
    {
        $product = Product::factory()->create([
            'name' => 'Produit sans solde',
            'reference' => 'REF-ZERO',
            'brand' => 'Marque sans solde',
            'price' => 25,
            'stock' => 0,
        ]);

        Sanctum::actingAs($this->admin());

        $this->getJson('/api/admin/stock/products?search=REF-ZERO')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.product.id', $product->id)
            ->assertJsonPath('data.0.product.reference', 'REF-ZERO')
            ->assertJsonPath('data.0.quantity', 0)
            ->assertJsonPath('data.0.status', 'out_of_stock')
            ->assertJsonPath('data.0.warehouse', null)
            ->assertJsonPath('data.0.location', null);

        $this->getJson('/api/admin/stock/products?status=out_of_stock')
            ->assertOk()
            ->assertJsonFragment(['reference' => 'REF-ZERO']);
    }

    public function test_reception_uses_weighted_average_and_replays_idempotently(): void
    {
        $admin = $this->admin();
        $supplier = Supplier::create([
            'name' => 'Fournisseur PUMP',
            'is_active' => true,
        ]);
        $warehouseId = $this->defaultWarehouseId();
        $product = Product::factory()->create([
            'name' => 'PUMP Mobile',
            'reference' => 'REF-PUMP-1',
            'price' => 500,
            'stock' => 0,
        ]);

        Sanctum::actingAs($admin);

        $this->getJson('/api/admin/stock/suppliers')
            ->assertOk()
            ->assertJsonFragment(['name' => 'Fournisseur PUMP']);

        $payload = [
            'supplier_id' => $supplier->id,
            'warehouse_id' => $warehouseId,
            'reference_number' => 'REC-PUMP-001',
            'supplier_invoice_number' => 'FACT-001',
            'received_at' => '2026-11-01 10:00:00',
            'items' => [
                ['product_id' => $product->id, 'quantity' => 2, 'unit_cost' => 10],
                ['product_id' => $product->id, 'quantity' => 2, 'unit_cost' => 20],
            ],
            'idempotency_key' => 'test-reception-pump',
        ];

        $response = $this->postJson('/api/admin/stock/receptions', $payload)
            ->assertCreated()
            ->assertJsonPath('replayed', false)
            ->assertJsonPath('data.reference_number', 'REC-PUMP-001');

        $this->assertEqualsWithDelta(60.0, $response->json('data.total_cost'), 0.01);
        $this->assertSame(4, (int) $product->fresh()->stock);

        $balance = StockBalance::query()
            ->where('product_id', $product->id)
            ->where('warehouse_id', $warehouseId)
            ->whereNull('location_id')
            ->firstOrFail();

        $this->assertSame(4, (int) $balance->quantity);
        $this->assertEqualsWithDelta(15.0, (float) $balance->average_cost, 0.0001);

        $this->assertEqualsWithDelta(10.0, (float) DB::table('stock_movements')
            ->where('idempotency_key', 'reception_item:test-reception-pump:0')
            ->value('unit_cost'), 0.0001);
        $this->assertEqualsWithDelta(20.0, (float) DB::table('stock_movements')
            ->where('idempotency_key', 'reception_item:test-reception-pump:1')
            ->value('unit_cost'), 0.0001);

        $receptionId = $response->json('data.id');

        $this->getJson('/api/admin/stock/receptions?search=FACT-001')
            ->assertOk()
            ->assertJsonPath('data.total', 1);
        $this->getJson('/api/admin/stock/receptions/'.$receptionId)
            ->assertOk()
            ->assertJsonPath('data.reference_number', 'REC-PUMP-001');

        $this->postJson('/api/admin/stock/receptions', $payload)
            ->assertOk()
            ->assertJsonPath('replayed', true)
            ->assertJsonPath('data.id', $receptionId);

        $this->assertSame(4, (int) $product->fresh()->stock);
    }

    public function test_adjustment_updates_stock_and_is_idempotent(): void
    {
        $product = Product::factory()->create([
            'name' => 'Produit ajusté',
            'stock' => 10,
        ]);

        Sanctum::actingAs($this->admin());

        $payload = [
            'product_id' => $product->id,
            'warehouse_id' => $this->defaultWarehouseId(),
            'direction' => 'in',
            'quantity' => 5,
            'reason' => 'Inventaire physique',
            'idempotency_key' => 'test-adjustment-1',
        ];

        $response = $this->postJson('/api/admin/stock/adjustments', $payload)
            ->assertCreated()
            ->assertJsonPath('replayed', false);

        $adjustmentId = $response->json('data.adjustment.id');

        $this->assertSame(15, (int) $product->fresh()->stock);
        $this->assertDatabaseHas('stock_adjustments', [
            'id' => $adjustmentId,
            'idempotency_key' => 'test-adjustment-1',
            'reason' => 'Inventaire physique',
        ]);
        $this->assertDatabaseHas('stock_movements', [
            'idempotency_key' => 'stock_adjustment:'.$adjustmentId,
            'movement_type' => 'adjustment_in',
            'quantity' => 5,
            'quantity_after' => 15,
        ]);

        $this->getJson('/api/admin/stock/adjustments')
            ->assertOk()
            ->assertJsonPath('data.total', 1);

        $this->postJson('/api/admin/stock/adjustments', $payload)
            ->assertOk()
            ->assertJsonPath('replayed', true)
            ->assertJsonPath('data.adjustment.id', $adjustmentId);

        $this->assertSame(15, (int) $product->fresh()->stock);
    }

    public function test_location_adjustment_uses_real_balance_image_and_rejects_negative_stock(): void
    {
        $casablancaId = $this->defaultWarehouseId();
        $product = Product::factory()->create([
            'name' => 'Pièce en rayon',
            'brand' => 'Marque Rayon',
            'reference' => 'REF-RAYON',
            'image' => 'products/rayon.jpg',
            'stock' => 3,
        ]);
        $location = Location::create([
            'warehouse_id' => $casablancaId,
            'name' => 'Casier A1',
            'code' => 'CAS-A1',
            'is_active' => true,
        ]);

        StockMovement::recordIn($product, $casablancaId, 5, [
            'location_id' => $location->id,
            'movement_type' => StockMovement::TYPE_ENTRY,
            'idempotency_key' => 'test-location-entry',
        ]);

        Sanctum::actingAs($this->admin());

        $productsResponse = $this->getJson('/api/admin/stock/products?per_page=100')
            ->assertOk();

        $row = collect($productsResponse->json('data'))
            ->firstWhere('location.id', $location->id);

        $this->assertNotNull($row);
        $this->assertSame('Pièce en rayon', $row['product']['name']);
        $this->assertSame('Marque Rayon', $row['product']['brand']);
        $this->assertSame('REF-RAYON', $row['product']['reference']);
        $this->assertSame($product->fresh()->image_url, $row['product']['image_url']);
        $this->assertStringEndsWith('/storage/products/rayon.jpg', $row['product']['image_url']);
        $this->assertSame('CAS', $row['warehouse']['code']);
        $this->assertSame('Casier A1', $row['location']['name']);
        $this->assertSame(5, $row['quantity']);

        $payload = [
            'product_id' => $product->id,
            'warehouse_id' => $casablancaId,
            'location_id' => $location->id,
            'direction' => 'in',
            'quantity' => 3,
            'reason' => 'Inventaire physique',
            'idempotency_key' => 'test-location-adjustment-1',
        ];

        $this->postJson('/api/admin/stock/adjustments', $payload)
            ->assertCreated()
            ->assertJsonPath('replayed', false);

        $this->assertDatabaseHas('stock_balances', [
            'product_id' => $product->id,
            'warehouse_id' => $casablancaId,
            'location_id' => $location->id,
            'quantity' => 8,
        ]);
        $this->assertSame(11, (int) $product->fresh()->stock);
        $this->assertDatabaseHas('stock_movements', [
            'product_id' => $product->id,
            'warehouse_id' => $casablancaId,
            'location_id' => $location->id,
            'movement_type' => 'adjustment_in',
            'quantity_before' => 5,
            'quantity_after' => 8,
        ]);

        $this->postJson('/api/admin/stock/adjustments', $payload)
            ->assertOk()
            ->assertJsonPath('replayed', true);

        $this->postJson('/api/admin/stock/adjustments', [
            'product_id' => $product->id,
            'warehouse_id' => $casablancaId,
            'location_id' => $location->id,
            'direction' => 'out',
            'quantity' => 20,
            'reason' => 'Perte',
            'idempotency_key' => 'test-location-adjustment-negative',
        ])->assertUnprocessable()->assertJsonValidationErrors('quantity');

        $this->assertSame(11, (int) $product->fresh()->stock);
    }

    public function test_transfer_moves_stock_without_changing_total_product_stock(): void
    {
        $product = Product::factory()->create([
            'name' => 'Produit transféré',
            'stock' => 10,
        ]);
        $fromWarehouseId = $this->defaultWarehouseId();
        $toWarehouse = Warehouse::query()->where('code', 'MEK')->firstOrFail();
        $location = Location::create([
            'warehouse_id' => $toWarehouse->id,
            'name' => 'Rayon Meknès',
            'code' => 'MEK-R1',
            'is_active' => true,
        ]);

        StockBalance::query()
            ->where('product_id', $product->id)
            ->where('warehouse_id', $fromWarehouseId)
            ->whereNull('location_id')
            ->update(['average_cost' => 12.5, 'valued_quantity' => 10]);

        Sanctum::actingAs($this->admin());

        $payload = [
            'movement_type' => 'transfer',
            'product_id' => $product->id,
            'warehouse_id' => $fromWarehouseId,
            'location_id' => null,
            'destination_warehouse_id' => $toWarehouse->id,
            'destination_location_id' => $location->id,
            'quantity' => 4,
            'notes' => 'Transfert de test',
            'idempotency_key' => 'test-transfer-1',
        ];

        $this->postJson('/api/admin/stock/movements', $payload)
            ->assertCreated()
            ->assertJsonPath('replayed', false);

        $this->assertSame(10, (int) $product->fresh()->stock);
        $this->assertSame(6, (int) StockBalance::query()
            ->where('product_id', $product->id)
            ->where('warehouse_id', $fromWarehouseId)
            ->whereNull('location_id')
            ->value('quantity'));
        $this->assertSame(4, (int) StockBalance::query()
            ->where('product_id', $product->id)
            ->where('warehouse_id', $toWarehouse->id)
            ->where('location_id', $location->id)
            ->value('quantity'));

        $this->assertEqualsWithDelta(12.5, (float) StockBalance::query()
            ->where('product_id', $product->id)
            ->where('warehouse_id', $toWarehouse->id)
            ->where('location_id', $location->id)
            ->value('average_cost'), 0.0001);
        $this->assertEqualsWithDelta(12.5, (float) DB::table('stock_movements')
            ->where('idempotency_key', 'test-transfer-1')
            ->value('unit_cost'), 0.0001);
        $this->assertEqualsWithDelta(12.5, (float) DB::table('stock_movements')
            ->where('idempotency_key', 'test-transfer-1:in')
            ->value('unit_cost'), 0.0001);

        $this->assertDatabaseHas('stock_movements', [
            'idempotency_key' => 'test-transfer-1',
            'movement_type' => 'transfer_out',
            'quantity_after' => 6,
        ]);
        $this->assertDatabaseHas('stock_movements', [
            'idempotency_key' => 'test-transfer-1:in',
            'movement_type' => 'transfer_in',
            'quantity_after' => 4,
        ]);

        $movements = $this->getJson('/api/admin/stock/movements?product_id='.$product->id)
            ->assertOk()
            ->json('data');

        $this->assertCount(3, $movements);

        $this->postJson('/api/admin/stock/movements', $payload)
            ->assertOk()
            ->assertJsonPath('replayed', true);

        $this->assertSame(10, (int) $product->fresh()->stock);
    }

    public function test_movement_type_filter_includes_transfer_and_adjustment_pairs(): void
    {
        $product = Product::factory()->create([
            'name' => 'Produit filtres mouvements',
            'stock' => 10,
        ]);
        $destinationWarehouse = Warehouse::query()->where('code', 'MEK')->firstOrFail();
        $destinationLocation = Location::create([
            'warehouse_id' => $destinationWarehouse->id,
            'name' => 'Rayon filtres',
            'code' => 'MEK-FILTER',
            'is_active' => true,
        ]);

        StockMovement::recordTransfer(
            $product,
            $this->defaultWarehouseId(),
            $destinationWarehouse->id,
            2,
            [
                'idempotency_key' => 'filter-transfer',
                'to_location_id' => $destinationLocation->id,
            ]
        );

        Sanctum::actingAs($this->admin());

        $this->postJson('/api/admin/stock/adjustments', [
            'product_id' => $product->id,
            'warehouse_id' => $this->defaultWarehouseId(),
            'direction' => 'in',
            'quantity' => 1,
            'reason' => 'Filtre ajustement',
            'idempotency_key' => 'filter-adjustment',
        ])->assertCreated();

        $transfers = $this->getJson('/api/admin/stock/movements?movement_type=transfer&per_page=100')
            ->assertOk()
            ->json('data');

        $this->assertCount(2, $transfers);
        $this->assertEqualsCanonicalizing(
            ['transfer_out', 'transfer_in'],
            array_column($transfers, 'movement_type')
        );

        $adjustments = $this->getJson('/api/admin/stock/movements?movement_type=adjustment&per_page=100')
            ->assertOk()
            ->json('data');

        $this->assertCount(1, $adjustments);
        $this->assertSame('adjustment_in', $adjustments[0]['movement_type']);
    }

    public function test_order_creation_and_cancellation_use_stock_movements(): void
    {
        $client = User::factory()->create(['role' => 'client']);
        $product = Product::factory()->create([
            'name' => 'Produit commandé',
            'price' => 100,
            'stock' => 10,
        ]);

        CartItem::create([
            'user_id' => $client->id,
            'product_id' => $product->id,
            'quantity' => 3,
        ]);

        Sanctum::actingAs($client);

        $response = $this->postJson('/api/orders', [
            'first_name' => 'Client',
            'last_name' => 'Test',
            'phone' => '0600000002',
            'email' => 'client.test@example.com',
            'address' => 'Adresse test',
            'city' => 'Casablanca',
            'postal_code' => '20000',
            'payment_method' => 'cash_on_delivery',
        ])->assertCreated();

        $orderId = $response->json('data.id');
        $orderNumber = $response->json('data.order_number');
        $orderItemId = (int) DB::table('order_items')
            ->where('order_id', $orderId)
            ->value('id');

        $this->assertSame(7, (int) $product->fresh()->stock);
        $this->assertDatabaseHas('stock_movements', [
            'idempotency_key' => 'order:'.$orderId.':item:'.$orderItemId,
            'movement_type' => 'order',
            'direction' => 'out',
            'quantity' => 3,
            'document_number' => $orderNumber,
            'user_id' => $client->id,
        ]);

        Sanctum::actingAs($this->admin());

        $this->patchJson('/api/admin/orders/'.$orderId.'/status', ['status' => 'cancelled'])
            ->assertOk();

        $this->assertSame(10, (int) $product->fresh()->stock);
        $this->assertSame(1, DB::table('stock_movements')
            ->where('movement_type', 'order_cancellation')
            ->where('reference_id', $orderId)
            ->count());

        $this->patchJson('/api/admin/orders/'.$orderId.'/status', ['status' => 'cancelled'])
            ->assertOk();

        $this->assertSame(10, (int) $product->fresh()->stock);
        $this->assertSame(1, DB::table('stock_movements')
            ->where('movement_type', 'order_cancellation')
            ->where('reference_id', $orderId)
            ->count());
    }

    public function test_order_creation_uses_default_warehouse_balance(): void
    {
        $client = User::factory()->create(['role' => 'client']);
        $product = Product::factory()->create([
            'name' => 'Produit multi-entrepôt commandé',
            'price' => 100,
            'stock' => 10,
        ]);
        $defaultWarehouseId = $this->defaultWarehouseId();
        $meknesId = (int) Warehouse::query()->where('code', 'MEK')->value('id');

        StockMovement::recordTransfer($product, $defaultWarehouseId, $meknesId, 8, [
            'idempotency_key' => 'order-multi-warehouse-transfer',
        ]);

        CartItem::create([
            'user_id' => $client->id,
            'product_id' => $product->id,
            'quantity' => 3,
        ]);

        Sanctum::actingAs($client);

        $response = $this->postJson('/api/orders', [
            'first_name' => 'Client',
            'last_name' => 'Test',
            'phone' => '0600000002',
            'email' => 'client.multi@example.com',
            'address' => 'Adresse test',
            'city' => 'Casablanca',
            'postal_code' => '20000',
            'payment_method' => 'cash_on_delivery',
        ]);

        $response->assertUnprocessable()->assertJsonValidationErrors('stock');
        $this->assertStringContainsString(
            'Quantité disponible : 2',
            $response->json('errors.stock.0')
        );

        $this->assertDatabaseCount('orders', 0);
        $this->assertSame(10, (int) $product->fresh()->stock);
        $this->assertSame(2, StockMovement::availableQuantity($product, $defaultWarehouseId));
    }

    public function test_order_item_idempotency_keys_do_not_collide_for_same_product(): void
    {
        $client = User::factory()->create(['role' => 'client']);
        $product = Product::factory()->create([
            'name' => 'Produit deux lignes',
            'price' => 100,
            'stock' => 10,
        ]);

        $orderId = DB::table('orders')->insertGetId([
            'user_id' => $client->id,
            'order_number' => 'LA-LIGNES001',
            'status' => 'pending',
            'subtotal' => 500,
            'shipping_cost' => 0,
            'total' => 500,
            'shipping_name' => 'Client Test',
            'shipping_phone' => '0600000004',
            'shipping_address' => 'Adresse test',
            'shipping_city' => 'Casablanca',
            'payment_method' => 'cash_on_delivery',
            'payment_status' => 'pending',
        ]);

        $firstItemId = DB::table('order_items')->insertGetId([
            'order_id' => $orderId,
            'product_id' => $product->id,
            'product_name' => $product->name,
            'product_reference' => $product->reference,
            'quantity' => 2,
            'unit_price' => 100,
            'line_total' => 200,
        ]);

        $secondItemId = DB::table('order_items')->insertGetId([
            'order_id' => $orderId,
            'product_id' => $product->id,
            'product_name' => $product->name,
            'product_reference' => $product->reference,
            'quantity' => 3,
            'unit_price' => 100,
            'line_total' => 300,
        ]);

        $warehouseId = $this->defaultWarehouseId();

        StockMovement::recordOut($product, $warehouseId, 2, [
            'movement_type' => StockMovement::TYPE_ORDER,
            'reference_type' => 'order',
            'reference_id' => $orderId,
            'idempotency_key' => 'order:'.$orderId.':item:'.$firstItemId,
        ]);

        StockMovement::recordOut($product, $warehouseId, 3, [
            'movement_type' => StockMovement::TYPE_ORDER,
            'reference_type' => 'order',
            'reference_id' => $orderId,
            'idempotency_key' => 'order:'.$orderId.':item:'.$secondItemId,
        ]);

        $this->assertSame(5, (int) $product->fresh()->stock);
        $this->assertDatabaseHas('stock_movements', [
            'idempotency_key' => 'order:'.$orderId.':item:'.$firstItemId,
            'quantity' => 2,
        ]);
        $this->assertDatabaseHas('stock_movements', [
            'idempotency_key' => 'order:'.$orderId.':item:'.$secondItemId,
            'quantity' => 3,
        ]);
        $this->assertSame(2, DB::table('stock_movements')
            ->where('reference_type', 'order')
            ->where('reference_id', $orderId)
            ->count());
    }

    public function test_pos_sale_creates_stock_movement_and_replay_does_not_duplicate_it(): void
    {
        $product = Product::factory()->create([
            'name' => 'Produit comptoir',
            'price' => 100,
            'stock' => 5,
        ]);

        Sanctum::actingAs($this->admin());

        $payload = [
            'items' => [
                ['product_id' => $product->id, 'quantity' => 2],
            ],
            'payment_method' => 'cash',
            'customer_name' => 'Client comptoir',
            'idempotency_key' => 'test-pos-movement',
        ];

        $response = $this->postJson('/api/admin/pos-sales', $payload)
            ->assertCreated()
            ->assertJsonPath('replayed', false);

        $saleId = $response->json('data.id');

        $this->assertSame(3, (int) $product->fresh()->stock);
        $this->assertDatabaseHas('stock_movements', [
            'idempotency_key' => 'pos_sale:'.$saleId,
            'movement_type' => 'pos_sale',
            'direction' => 'out',
            'quantity' => 2,
            'reference_id' => $saleId,
            'document_number' => $response->json('data.sale_number'),
        ]);

        $this->postJson('/api/admin/pos-sales', $payload)
            ->assertOk()
            ->assertJsonPath('replayed', true)
            ->assertJsonPath('data.id', $saleId);

        $this->assertSame(3, (int) $product->fresh()->stock);
        $this->assertSame(1, DB::table('stock_movements')
            ->where('idempotency_key', 'pos_sale:'.$saleId)
            ->count());
    }

    public function test_product_api_stock_changes_create_traceable_movements(): void
    {
        Sanctum::actingAs($this->admin());

        $response = $this->postJson('/api/products', [
            'name' => 'Produit créé avec stock',
            'reference' => 'REF-CREATE-STOCK',
            'brand' => 'Marque API',
            'price' => 100,
            'stock' => 8,
        ])->assertCreated();

        $productId = $response->json('id');

        $this->assertSame(8, (int) Product::findOrFail($productId)->stock);
        $this->assertDatabaseHas('stock_movements', [
            'idempotency_key' => 'product_create:'.$productId,
            'movement_type' => 'entry',
            'direction' => 'in',
            'quantity' => 8,
        ]);

        $this->putJson('/api/products/'.$productId, ['stock' => 12])
            ->assertOk()
            ->assertJsonPath('stock', 12);

        $this->assertSame(12, (int) Product::findOrFail($productId)->stock);
        $this->assertDatabaseHas('stock_adjustments', [
            'product_id' => $productId,
            'direction' => 'in',
            'quantity' => 4,
            'reason' => 'Ajustement depuis la fiche produit',
        ]);
        $this->assertDatabaseHas('stock_movements', [
            'product_id' => $productId,
            'movement_type' => 'adjustment_in',
            'quantity' => 4,
            'quantity_after' => 12,
        ]);
    }

    public function test_product_api_stock_decrease_is_limited_to_default_warehouse(): void
    {
        $product = Product::factory()->create([
            'name' => 'Produit stock API multi-entrepôt',
            'stock' => 10,
        ]);
        $defaultWarehouseId = $this->defaultWarehouseId();
        $meknesId = (int) Warehouse::query()->where('code', 'MEK')->value('id');

        StockMovement::recordTransfer($product, $defaultWarehouseId, $meknesId, 8, [
            'idempotency_key' => 'product-api-multi-warehouse-transfer',
        ]);

        Sanctum::actingAs($this->admin());

        $response = $this->putJson('/api/products/'.$product->id, ['stock' => 5]);

        $response->assertUnprocessable()->assertJsonValidationErrors('stock');
        $this->assertStringContainsString(
            'Quantité disponible : 2',
            $response->json('errors.stock.0')
        );

        $this->assertSame(10, (int) $product->fresh()->stock);
        $this->assertSame(2, StockMovement::availableQuantity($product, $defaultWarehouseId));
    }

    public function test_stock_movement_idempotency_key_cannot_be_reused_for_another_product(): void
    {
        $firstProduct = Product::factory()->create(['stock' => 5]);
        $secondProduct = Product::factory()->create(['stock' => 5]);
        $warehouseId = $this->defaultWarehouseId();

        StockMovement::recordIn($firstProduct, $warehouseId, 2, [
            'movement_type' => StockMovement::TYPE_RECEPTION,
            'idempotency_key' => 'shared-movement-key',
        ]);

        try {
            StockMovement::recordIn($secondProduct, $warehouseId, 2, [
                'movement_type' => StockMovement::TYPE_RECEPTION,
                'idempotency_key' => 'shared-movement-key',
            ]);
            $this->fail('La réutilisation de la clé sur un autre produit aurait dû échouer.');
        } catch (ValidationException $exception) {
            $this->assertArrayHasKey('idempotency_key', $exception->errors());
        }

        $this->assertSame(7, (int) $firstProduct->fresh()->stock);
        $this->assertSame(5, (int) $secondProduct->fresh()->stock);
        $this->assertSame(1, DB::table('stock_movements')
            ->where('idempotency_key', 'shared-movement-key')
            ->count());
    }

    public function test_export_returns_filtered_utf8_csv(): void
    {
        Product::factory()->create([
            'name' => 'Export unique',
            'reference' => 'REF-EXPORT',
            'brand' => 'Marque Export',
            'price' => 50,
            'stock' => 20,
        ]);
        Product::factory()->create([
            'name' => 'Hors export',
            'reference' => 'REF-HORS-EXPORT',
            'brand' => 'Autre marque',
            'price' => 20,
            'stock' => 2,
        ]);

        Sanctum::actingAs($this->admin());

        $response = $this->getJson('/api/admin/stock/export?search=Export unique')
            ->assertOk()
            ->assertHeader('Content-Type', 'text/csv; charset=UTF-8')
            ->assertHeader('Content-Disposition', 'attachment; filename="stock-export.csv"');

        $content = $response->streamedContent();

        $this->assertTrue(str_starts_with($content, "\xEF\xBB\xBF"));
        $this->assertStringContainsString('Export unique', $content);
        $this->assertStringContainsString('REF-EXPORT', $content);
        $this->assertStringNotContainsString('Hors export', $content);
    }

    public function test_stock_endpoints_require_authenticated_admin(): void
    {
        $this->getJson('/api/admin/stock/overview')->assertUnauthorized();

        Sanctum::actingAs(User::factory()->create(['role' => 'client']));

        $this->getJson('/api/admin/stock/overview')->assertForbidden();
        $this->getJson('/api/admin/stock/products')->assertForbidden();
        $this->postJson('/api/admin/stock/adjustments', [])->assertForbidden();
    }

    public function test_backfill_throws_when_partial_stock_state_is_detected(): void
    {
        $product = Product::factory()->create(['stock' => 4]);

        DB::table('stock_movements')->delete();

        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessage('état partiel détecté');

        $this->runBackfill();
    }

    public function test_backfill_refuses_when_products_are_missing_balances(): void
    {
        Product::factory()->create(['stock' => 6]);
        $this->rawProduct('Produit sans solde', 4);

        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessage('tous les produits');

        $this->runBackfill();
    }

    public function test_backfill_refuses_when_physical_returns_are_already_recorded(): void
    {
        $user = User::factory()->create(['role' => 'client']);
        $productId = $this->rawProduct('Produit retour backfill', 5);

        $orderId = DB::table('orders')->insertGetId([
            'user_id' => $user->id,
            'order_number' => 'LA-BACK-RETURN',
            'status' => 'delivered',
            'subtotal' => 100,
            'shipping_cost' => 0,
            'total' => 100,
            'shipping_name' => 'Client Retour',
            'shipping_phone' => '0600000003',
            'shipping_address' => 'Adresse retour',
            'shipping_city' => 'Casablanca',
            'payment_method' => 'cash_on_delivery',
            'payment_status' => 'paid',
            'created_at' => '2026-10-01 10:00:00',
            'updated_at' => '2026-10-01 10:00:00',
        ]);

        DB::table('order_items')->insert([
            'order_id' => $orderId,
            'product_id' => $productId,
            'product_name' => 'Produit retour backfill',
            'product_reference' => 'REF-BACK-RETURN',
            'quantity' => 2,
            'returned_quantity' => 1,
            'unit_price' => 50,
            'line_total' => 100,
            'created_at' => '2026-10-01 10:00:00',
            'updated_at' => '2026-10-01 10:00:00',
        ]);

        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessage('retours physiques');

        $this->runBackfill();
    }

    public function test_backfill_detects_cas_mek_code_conflict(): void
    {
        $this->rawProduct('Produit conflit entrepôt', 5);

        DB::table('warehouses')->where('code', 'CAS')->update([
            'name' => 'Ancien nom Casablanca',
            'updated_at' => now(),
        ]);

        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessage('CAS');

        $this->runBackfill();
    }

    public function test_product_with_stock_history_cannot_be_deleted(): void
    {
        $product = Product::factory()->create([
            'name' => 'Produit protégé',
            'stock' => 3,
        ]);

        Sanctum::actingAs($this->admin());

        $this->deleteJson('/api/products/'.$product->id)
            ->assertUnprocessable()
            ->assertJsonValidationErrors('product');

        $this->assertDatabaseHas('products', ['id' => $product->id]);
        $this->assertSame(3, (int) $product->fresh()->stock);

        $emptyProduct = Product::factory()->create([
            'name' => 'Produit supprimable',
            'stock' => 0,
        ]);

        $this->deleteJson('/api/products/'.$emptyProduct->id)->assertOk();
        $this->assertDatabaseMissing('products', ['id' => $emptyProduct->id]);
    }

    public function test_product_with_adjustment_or_reception_history_cannot_be_deleted(): void
    {
        Sanctum::actingAs($this->admin());

        $adjustedProduct = Product::factory()->create([
            'name' => 'Produit avec ajustement',
            'stock' => 0,
        ]);

        DB::table('stock_movements')->where('product_id', $adjustedProduct->id)->delete();
        DB::table('stock_balances')->where('product_id', $adjustedProduct->id)->delete();
        DB::table('stock_adjustments')->insert([
            'product_id' => $adjustedProduct->id,
            'warehouse_id' => $this->defaultWarehouseId(),
            'direction' => 'in',
            'quantity' => 1,
            'reason' => 'Historique protégé',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->deleteJson('/api/products/'.$adjustedProduct->id)
            ->assertUnprocessable()
            ->assertJsonValidationErrors('product');

        DB::table('stock_adjustments')->where('product_id', $adjustedProduct->id)->delete();

        $receivedProduct = Product::factory()->create([
            'name' => 'Produit avec réception',
            'stock' => 0,
        ]);

        DB::table('stock_movements')->where('product_id', $receivedProduct->id)->delete();
        DB::table('stock_balances')->where('product_id', $receivedProduct->id)->delete();

        $receptionId = DB::table('supplier_receptions')->insertGetId([
            'supplier_id' => null,
            'warehouse_id' => $this->defaultWarehouseId(),
            'reference_number' => 'REC-PROTECT-001',
            'received_at' => now(),
            'status' => 'completed',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        DB::table('supplier_reception_items')->insert([
            'supplier_reception_id' => $receptionId,
            'product_id' => $receivedProduct->id,
            'quantity' => 1,
            'unit_cost' => 10,
            'line_total' => 10,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->deleteJson('/api/products/'.$receivedProduct->id)
            ->assertUnprocessable()
            ->assertJsonValidationErrors('product');

        $this->assertDatabaseHas('products', ['id' => $adjustedProduct->id]);
        $this->assertDatabaseHas('products', ['id' => $receivedProduct->id]);
    }

    public function test_refund_is_financial_only_and_physical_return_is_explicit_and_idempotent(): void
    {
        $client = User::factory()->create(['role' => 'client']);
        $product = Product::factory()->create([
            'name' => 'Produit remboursé',
            'price' => 100,
            'stock' => 10,
        ]);

        CartItem::create([
            'user_id' => $client->id,
            'product_id' => $product->id,
            'quantity' => 2,
        ]);

        Sanctum::actingAs($client);
        $orderId = $this->postJson('/api/orders', [
            'first_name' => 'Client',
            'last_name' => 'Test',
            'phone' => '0600000005',
            'email' => 'refund@example.com',
            'address' => 'Adresse test',
            'city' => 'Casablanca',
            'payment_method' => 'cash_on_delivery',
        ])->assertCreated()->json('data.id');

        $orderItemId = (int) DB::table('order_items')
            ->where('order_id', $orderId)
            ->value('id');

        $this->assertSame(8, (int) $product->fresh()->stock);

        Sanctum::actingAs($this->admin());

        $this->postJson('/api/admin/orders/'.$orderId.'/returns', [
            'items' => [['order_item_id' => $orderItemId, 'quantity' => 1]],
            'idempotency_key' => 'order-return-1',
        ])->assertOk()->assertJsonPath('replayed', false);

        $this->assertSame(9, (int) $product->fresh()->stock);
        $this->assertSame(1, (int) DB::table('order_items')->where('id', $orderItemId)->value('returned_quantity'));

        $this->postJson('/api/admin/orders/'.$orderId.'/returns', [
            'items' => [['order_item_id' => $orderItemId, 'quantity' => 1]],
            'idempotency_key' => 'order-return-1',
        ])->assertOk()->assertJsonPath('replayed', true);

        $this->assertSame(9, (int) $product->fresh()->stock);
        $this->assertSame(1, DB::table('stock_movements')
            ->where('movement_type', StockMovement::TYPE_ORDER_RETURN)
            ->where('reference_id', $orderId)
            ->count());

        $this->patchJson('/api/admin/orders/'.$orderId.'/payment-status', [
            'payment_status' => 'refunded',
        ])->assertOk();

        $this->assertSame(9, (int) $product->fresh()->stock);
        $this->assertDatabaseMissing('stock_movements', [
            'movement_type' => StockMovement::TYPE_ORDER_REFUND,
            'reference_id' => $orderId,
        ]);

        $this->postJson('/api/admin/orders/'.$orderId.'/returns', [
            'items' => [['order_item_id' => $orderItemId, 'quantity' => 1]],
            'idempotency_key' => 'order-return-2',
        ])->assertOk();

        $this->assertSame(10, (int) $product->fresh()->stock);
        $this->assertSame(2, (int) DB::table('order_items')->where('id', $orderItemId)->value('returned_quantity'));

        $this->postJson('/api/admin/orders/'.$orderId.'/returns', [
            'items' => [['order_item_id' => $orderItemId, 'quantity' => 1]],
            'idempotency_key' => 'order-return-3',
        ])->assertUnprocessable()->assertJsonValidationErrors('items');

        $this->assertSame(10, (int) $product->fresh()->stock);
    }

    public function test_cancelling_an_order_after_refund_restocks_only_remaining_items(): void
    {
        $client = User::factory()->create(['role' => 'client']);
        $product = Product::factory()->create([
            'name' => 'Produit remboursé puis annulé',
            'price' => 100,
            'stock' => 10,
        ]);

        CartItem::create([
            'user_id' => $client->id,
            'product_id' => $product->id,
            'quantity' => 3,
        ]);

        Sanctum::actingAs($client);
        $orderId = $this->postJson('/api/orders', [
            'first_name' => 'Client',
            'last_name' => 'Test',
            'phone' => '0600000006',
            'email' => 'refund-cancel@example.com',
            'address' => 'Adresse test',
            'city' => 'Casablanca',
            'payment_method' => 'cash_on_delivery',
        ])->assertCreated()->json('data.id');

        $orderItemId = (int) DB::table('order_items')
            ->where('order_id', $orderId)
            ->value('id');

        Sanctum::actingAs($this->admin());

        $this->postJson('/api/admin/orders/'.$orderId.'/returns', [
            'items' => [['order_item_id' => $orderItemId, 'quantity' => 1]],
            'idempotency_key' => 'order-return-before-cancel',
        ])->assertOk();

        $this->patchJson('/api/admin/orders/'.$orderId.'/payment-status', [
            'payment_status' => 'refunded',
        ])->assertOk();

        $this->assertSame(8, (int) $product->fresh()->stock);

        $this->patchJson('/api/admin/orders/'.$orderId.'/status', [
            'status' => 'cancelled',
        ])->assertOk();

        $this->assertSame(10, (int) $product->fresh()->stock);
        $this->assertDatabaseHas('stock_movements', [
            'movement_type' => StockMovement::TYPE_ORDER_CANCELLATION,
            'reference_id' => $orderId,
            'direction' => 'in',
            'quantity' => 2,
        ]);
        $this->assertSame(3, (int) DB::table('order_items')->where('id', $orderItemId)->value('returned_quantity'));
        $this->assertSame(1, DB::table('stock_movements')
            ->where('movement_type', StockMovement::TYPE_ORDER_CANCELLATION)
            ->where('reference_id', $orderId)
            ->count());
    }

    public function test_refunding_an_order_after_cancellation_does_not_change_stock(): void
    {
        $client = User::factory()->create(['role' => 'client']);
        $product = Product::factory()->create([
            'name' => 'Produit annulé puis remboursé',
            'price' => 100,
            'stock' => 10,
        ]);

        CartItem::create([
            'user_id' => $client->id,
            'product_id' => $product->id,
            'quantity' => 2,
        ]);

        Sanctum::actingAs($client);
        $orderId = $this->postJson('/api/orders', [
            'first_name' => 'Client',
            'last_name' => 'Test',
            'phone' => '0600000007',
            'email' => 'cancel-refund@example.com',
            'address' => 'Adresse test',
            'city' => 'Casablanca',
            'payment_method' => 'cash_on_delivery',
        ])->assertCreated()->json('data.id');

        Sanctum::actingAs($this->admin());
        $this->patchJson('/api/admin/orders/'.$orderId.'/status', [
            'status' => 'cancelled',
        ])->assertOk();

        $this->patchJson('/api/admin/orders/'.$orderId.'/payment-status', [
            'payment_status' => 'refunded',
        ])->assertOk();

        $this->assertSame(10, (int) $product->fresh()->stock);
        $this->assertSame(1, DB::table('stock_movements')
            ->where('reference_type', 'order')
            ->where('reference_id', $orderId)
            ->where('movement_type', StockMovement::TYPE_ORDER_CANCELLATION)
            ->count());
        $this->assertDatabaseMissing('stock_movements', [
            'movement_type' => StockMovement::TYPE_ORDER_REFUND,
            'reference_id' => $orderId,
        ]);
    }

    public function test_cancelled_pos_sale_only_restocks_explicit_returned_quantities_once(): void
    {
        $admin = $this->admin();
        $product = Product::factory()->create([
            'name' => 'Produit POS annulé',
            'price' => 100,
            'stock' => 5,
        ]);

        Sanctum::actingAs($admin);
        $saleId = $this->postJson('/api/admin/pos-sales', [
            'items' => [['product_id' => $product->id, 'quantity' => 2]],
            'payment_method' => 'cash',
            'idempotency_key' => 'pos-cancelled-restock',
        ])->assertCreated()->json('data.id');

        $saleItemId = (int) DB::table('pos_sale_items')
            ->where('pos_sale_id', $saleId)
            ->value('id');

        $this->assertSame(3, (int) $product->fresh()->stock);

        $this->patchJson('/api/admin/pos-sales/'.$saleId.'/cancel')
            ->assertOk()
            ->assertJsonPath('replayed', false);

        $this->assertDatabaseHas('pos_sales', [
            'id' => $saleId,
            'status' => 'cancelled',
            'payment_status' => 'paid',
        ]);
        $this->assertSame(3, (int) $product->fresh()->stock);
        $this->assertSame(0, DB::table('stock_movements')
            ->where('movement_type', StockMovement::TYPE_POS_SALE_CANCELLATION)
            ->where('reference_id', $saleId)
            ->count());

        $this->patchJson('/api/admin/pos-sales/'.$saleId.'/cancel')
            ->assertOk()
            ->assertJsonPath('replayed', true);

        $this->postJson('/api/admin/pos-sales/'.$saleId.'/returns', [
            'items' => [['pos_sale_item_id' => $saleItemId, 'quantity' => 1]],
            'idempotency_key' => 'pos-return-1',
        ])->assertOk()->assertJsonPath('replayed', false);

        $this->assertSame(4, (int) $product->fresh()->stock);
        $this->assertDatabaseHas('stock_movements', [
            'movement_type' => StockMovement::TYPE_POS_SALE_RETURN,
            'reference_id' => $saleId,
            'direction' => 'in',
            'quantity' => 1,
        ]);

        $this->postJson('/api/admin/pos-sales/'.$saleId.'/returns', [
            'items' => [['pos_sale_item_id' => $saleItemId, 'quantity' => 1]],
            'idempotency_key' => 'pos-return-1',
        ])->assertOk()->assertJsonPath('replayed', true);

        $this->assertSame(4, (int) $product->fresh()->stock);

        $this->postJson('/api/admin/pos-sales/'.$saleId.'/returns', [
            'items' => [['pos_sale_item_id' => $saleItemId, 'quantity' => 1]],
            'idempotency_key' => 'pos-return-2',
        ])->assertOk();

        $this->assertSame(5, (int) $product->fresh()->stock);
        $this->assertSame(2, (int) DB::table('pos_sale_items')->where('id', $saleItemId)->value('returned_quantity'));

        $this->postJson('/api/admin/pos-sales/'.$saleId.'/returns', [
            'items' => [['pos_sale_item_id' => $saleItemId, 'quantity' => 1]],
            'idempotency_key' => 'pos-return-3',
        ])->assertUnprocessable()->assertJsonValidationErrors('items');

        $this->assertSame(5, (int) $product->fresh()->stock);
    }

    public function test_pos_cancel_with_partial_return_restocks_only_selected_quantity(): void
    {
        $product = Product::factory()->create([
            'name' => 'Produit POS retour partiel',
            'price' => 100,
            'stock' => 5,
        ]);

        Sanctum::actingAs($this->admin());
        $saleId = $this->postJson('/api/admin/pos-sales', [
            'items' => [['product_id' => $product->id, 'quantity' => 2]],
            'payment_method' => 'cash',
            'idempotency_key' => 'pos-partial-cancel',
        ])->assertCreated()->json('data.id');

        $saleItemId = (int) DB::table('pos_sale_items')
            ->where('pos_sale_id', $saleId)
            ->value('id');

        $payload = [
            'items' => [['pos_sale_item_id' => $saleItemId, 'quantity' => 1]],
            'idempotency_key' => 'pos-cancel-return-1',
        ];

        $this->patchJson('/api/admin/pos-sales/'.$saleId.'/cancel', $payload)
            ->assertOk()
            ->assertJsonPath('replayed', false);

        $this->assertSame(4, (int) $product->fresh()->stock);
        $this->assertDatabaseHas('stock_movements', [
            'movement_type' => StockMovement::TYPE_POS_SALE_CANCELLATION,
            'reference_id' => $saleId,
            'direction' => 'in',
            'quantity' => 1,
        ]);

        $this->patchJson('/api/admin/pos-sales/'.$saleId.'/cancel', $payload)
            ->assertOk()
            ->assertJsonPath('replayed', true);

        $this->assertSame(4, (int) $product->fresh()->stock);
        $this->assertSame(1, DB::table('stock_movements')
            ->where('movement_type', StockMovement::TYPE_POS_SALE_CANCELLATION)
            ->where('reference_id', $saleId)
            ->count());

        $this->postJson('/api/admin/pos-sales/'.$saleId.'/returns', [
            'items' => [['pos_sale_item_id' => $saleItemId, 'quantity' => 1]],
            'idempotency_key' => 'pos-late-return-1',
        ])->assertOk();

        $this->assertSame(5, (int) $product->fresh()->stock);
        $this->assertSame(2, (int) DB::table('pos_sale_items')->where('id', $saleItemId)->value('returned_quantity'));
    }

    public function test_backfill_down_refuses_to_delete_live_movements(): void
    {
        $productId = $this->rawProduct('Produit rollback', 10);
        $product = Product::findOrFail($productId);

        $this->runBackfill();

        $admin = $this->admin();
        Sanctum::actingAs($admin);
        $this->postJson('/api/admin/stock/adjustments', [
            'product_id' => $product->id,
            'warehouse_id' => $this->defaultWarehouseId(),
            'direction' => 'in',
            'quantity' => 2,
            'reason' => 'Ajustement live',
            'idempotency_key' => 'live-adjustment-rollback',
        ])->assertCreated();

        $movementCount = DB::table('stock_movements')->count();
        $balanceCount = DB::table('stock_balances')->count();

        try {
            $this->runBackfillDown();
            $this->fail('Le rollback du backfill aurait dû être refusé en présence de mouvements live.');
        } catch (\RuntimeException $exception) {
            $this->assertStringContainsString('mouvements de stock réels', $exception->getMessage());
        }

        $this->assertSame($movementCount, DB::table('stock_movements')->count());
        $this->assertSame($balanceCount, DB::table('stock_balances')->count());
        $this->assertSame(1, DB::table('stock_movements')->where('reference_type', 'stock_adjustment')->count());
        $this->assertSame(12, (int) $product->fresh()->stock);
        $this->assertSame(12, (int) StockBalance::query()->where('product_id', $product->id)->sum('quantity'));
    }

    public function test_backfill_down_cleans_backfill_data_when_no_live_movements_exist(): void
    {
        $productId = $this->rawProduct('Produit rollback propre', 10);

        $this->runBackfill();

        $this->runBackfillDown();

        $this->assertSame(0, DB::table('stock_movements')
            ->where('idempotency_key', 'like', 'backfill:%')
            ->count());
        $this->assertSame(0, DB::table('stock_balances')->count());

        $this->runBackfill();

        $this->assertSame(1, DB::table('stock_movements')
            ->where('idempotency_key', 'like', 'backfill:%')
            ->count());
        $this->assertSame(1, DB::table('stock_balances')->where('product_id', $productId)->count());
        $this->assertSame(10, (int) DB::table('products')->where('id', $productId)->value('stock'));
    }

    public function test_warehouse_and_location_endpoints_manage_depots_and_protect_used_records(): void
    {
        $admin = $this->admin();
        Sanctum::actingAs($admin);

        $emptyWarehouse = Warehouse::create([
            'name' => 'Entrepôt vide',
            'code' => 'VIDE',
            'city' => 'Rabat',
            'is_default' => false,
            'is_active' => true,
        ]);

        $this->getJson('/api/admin/stock/warehouses')
            ->assertOk()
            ->assertJsonPath('data.0.name', 'Casablanca')
            ->assertJsonFragment(['name' => 'Entrepôt vide']);

        $this->postJson('/api/admin/stock/warehouses', [
            'name' => 'Nouvel entrepôt',
            'code' => 'nouv',
            'city' => 'Fès',
        ])->assertCreated()
            ->assertJsonPath('data.code', 'NOUV');

        $this->deleteJson('/api/admin/stock/warehouses/'.$emptyWarehouse->id)->assertOk();
        $this->assertDatabaseMissing('warehouses', ['id' => $emptyWarehouse->id]);

        $product = Product::factory()->create([
            'name' => 'Produit emplacement',
            'stock' => 10,
        ]);
        $meknes = Warehouse::query()->where('code', 'MEK')->firstOrFail();
        $location = Location::create([
            'warehouse_id' => $meknes->id,
            'name' => 'Rayon protégé',
            'code' => 'MEK-P1',
            'is_active' => true,
        ]);

        $this->getJson('/api/admin/stock/locations?warehouse_id='.$meknes->id)
            ->assertOk()
            ->assertJsonPath('data.0.name', 'Rayon protégé');

        $this->postJson('/api/admin/stock/movements', [
            'movement_type' => 'transfer',
            'product_id' => $product->id,
            'warehouse_id' => $this->defaultWarehouseId(),
            'destination_warehouse_id' => $meknes->id,
            'destination_location_id' => $location->id,
            'quantity' => 5,
            'idempotency_key' => 'test-location-protection',
        ])->assertCreated();

        $this->putJson('/api/admin/stock/locations/'.$location->id, [
            'warehouse_id' => $this->defaultWarehouseId(),
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('warehouse_id');

        $this->assertDatabaseHas('locations', [
            'id' => $location->id,
            'warehouse_id' => $meknes->id,
        ]);

        $this->putJson('/api/admin/stock/locations/'.$location->id, [
            'name' => 'Rayon protégé renommé',
            'code' => 'mek-p1b',
        ])->assertOk()
            ->assertJsonPath('data.name', 'Rayon protégé renommé')
            ->assertJsonPath('data.code', 'MEK-P1B');

        $this->deleteJson('/api/admin/stock/locations/'.$location->id)
            ->assertUnprocessable()
            ->assertJsonValidationErrors('location');

        $this->deleteJson('/api/admin/stock/warehouses/'.$this->defaultWarehouseId())
            ->assertUnprocessable()
            ->assertJsonValidationErrors('warehouse');
    }

    public function test_stock_movement_idempotency_key_cannot_be_reused_for_different_location(): void
    {
        $product = Product::factory()->create(['stock' => 5]);
        $warehouseId = $this->defaultWarehouseId();
        $location = Location::create([
            'warehouse_id' => $warehouseId,
            'name' => 'Rayon A',
            'code' => 'CAS-A',
            'is_active' => true,
        ]);

        StockMovement::recordIn($product, $warehouseId, 2, [
            'movement_type' => StockMovement::TYPE_ENTRY,
            'idempotency_key' => 'same-key-different-location',
            'location_id' => null,
        ]);

        $this->expectException(ValidationException::class);

        StockMovement::recordIn($product, $warehouseId, 2, [
            'movement_type' => StockMovement::TYPE_ENTRY,
            'idempotency_key' => 'same-key-different-location',
            'location_id' => $location->id,
        ]);
    }

    public function test_adjustment_rejects_same_idempotency_key_with_different_payload(): void
    {
        $product = Product::factory()->create(['stock' => 10]);
        Sanctum::actingAs($this->admin());

        $payload = [
            'product_id' => $product->id,
            'warehouse_id' => $this->defaultWarehouseId(),
            'direction' => 'in',
            'quantity' => 2,
            'reason' => 'Inventaire',
            'idempotency_key' => 'adjustment-same-key',
        ];

        $this->postJson('/api/admin/stock/adjustments', $payload)->assertCreated();

        $this->postJson('/api/admin/stock/adjustments', array_merge($payload, ['quantity' => 3]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('idempotency_key');

        $this->assertSame(12, (int) $product->fresh()->stock);
    }

    public function test_reception_rejects_same_idempotency_key_with_different_payload(): void
    {
        $product = Product::factory()->create(['stock' => 0]);
        Sanctum::actingAs($this->admin());

        $payload = [
            'supplier_id' => null,
            'warehouse_id' => $this->defaultWarehouseId(),
            'reference_number' => 'REC-SAME-001',
            'items' => [
                ['product_id' => $product->id, 'quantity' => 2],
            ],
            'idempotency_key' => 'reception-same-key',
        ];

        $this->postJson('/api/admin/stock/receptions', $payload)->assertCreated();

        $this->postJson('/api/admin/stock/receptions', [
            'supplier_id' => null,
            'warehouse_id' => $this->defaultWarehouseId(),
            'reference_number' => 'REC-SAME-001',
            'items' => [
                ['product_id' => $product->id, 'quantity' => 5],
            ],
            'idempotency_key' => 'reception-same-key',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('idempotency_key');

        $this->assertSame(2, (int) $product->fresh()->stock);
    }

    public function test_returned_quantity_migration_down_refuses_when_returns_exist(): void
    {
        $client = User::factory()->create(['role' => 'client']);
        $product = Product::factory()->create(['stock' => 10, 'price' => 100]);

        CartItem::create([
            'user_id' => $client->id,
            'product_id' => $product->id,
            'quantity' => 2,
        ]);

        Sanctum::actingAs($client);
        $orderId = $this->postJson('/api/orders', [
            'first_name' => 'Client',
            'last_name' => 'Test',
            'phone' => '0600000099',
            'email' => 'down@example.com',
            'address' => 'Adresse test',
            'city' => 'Casablanca',
            'payment_method' => 'cash_on_delivery',
        ])->assertCreated()->json('data.id');

        $orderItemId = (int) DB::table('order_items')->where('order_id', $orderId)->value('id');
        Sanctum::actingAs($this->admin());
        $this->postJson('/api/admin/orders/'.$orderId.'/returns', [
            'items' => [['order_item_id' => $orderItemId, 'quantity' => 1]],
            'idempotency_key' => 'return-before-down',
        ])->assertOk();

        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessage('retours');

        $this->runReturnedQuantityMigrationDown();
    }

    public function test_historical_unvalued_stock_is_not_costed_by_first_reception(): void
    {
        $product = Product::factory()->create([
            'name' => 'Stock historique non valorisée',
            'price' => 100,
            'stock' => 10,
        ]);
        $warehouseId = $this->defaultWarehouseId();

        Sanctum::actingAs($this->admin());

        $this->postJson('/api/admin/stock/receptions', [
            'warehouse_id' => $warehouseId,
            'reference_number' => 'REC-VAL-001',
            'received_at' => '2026-12-01 10:00:00',
            'items' => [
                ['product_id' => $product->id, 'quantity' => 5, 'unit_cost' => 20],
            ],
            'idempotency_key' => 'test-reception-valued',
        ])->assertCreated();

        $balance = StockBalance::query()
            ->where('product_id', $product->id)
            ->where('warehouse_id', $warehouseId)
            ->whereNull('location_id')
            ->firstOrFail();

        $this->assertSame(15, (int) $balance->quantity);
        $this->assertSame(5, (int) $balance->valued_quantity);
        $this->assertEqualsWithDelta(20.0, (float) $balance->average_cost, 0.0001);
        $this->assertSame(15, (int) $product->fresh()->stock);

        $row = $this->getJson('/api/admin/stock/products?search=historique')
            ->assertOk()
            ->assertJsonPath('data.0.quantity', 15)
            ->assertJsonPath('data.0.valued_quantity', 5)
            ->assertJsonPath('data.0.unvalued_quantity', 10)
            ->json('data.0');

        $this->assertEqualsWithDelta(100.0, (float) $row['purchase_value'], 0.01);
        $this->assertEqualsWithDelta(500.0, (float) $row['valued_sale_value'], 0.01);
        $this->assertEqualsWithDelta(1500.0, (float) $row['sale_value'], 0.01);

        $stats = $this->getJson('/api/admin/stock/overview')
            ->assertOk()
            ->assertJsonPath('data.stats.total_units', 15)
            ->assertJsonPath('data.stats.valued_units', 5)
            ->assertJsonPath('data.stats.unvalued_units', 10)
            ->json('data.stats');

        $this->assertEqualsWithDelta(100.0, (float) $stats['purchase_value'], 0.01);
        $this->assertEqualsWithDelta(500.0, (float) $stats['valued_sale_value'], 0.01);
        $this->assertEqualsWithDelta(1500.0, (float) $stats['sale_value'], 0.01);
    }

    public function test_outbound_movement_consumes_valued_stock_first_and_clears_pump(): void
    {
        $product = Product::factory()->create([
            'name' => 'Stock sortie valorisée',
            'price' => 50,
            'stock' => 10,
        ]);
        $warehouseId = $this->defaultWarehouseId();

        Sanctum::actingAs($this->admin());

        $this->postJson('/api/admin/stock/receptions', [
            'warehouse_id' => $warehouseId,
            'reference_number' => 'REC-VAL-002',
            'received_at' => '2026-12-01 10:00:00',
            'items' => [
                ['product_id' => $product->id, 'quantity' => 5, 'unit_cost' => 20],
            ],
            'idempotency_key' => 'test-reception-valued-out',
        ])->assertCreated();

        $this->postJson('/api/admin/stock/movements', [
            'movement_type' => 'exit',
            'product_id' => $product->id,
            'warehouse_id' => $warehouseId,
            'quantity' => 8,
            'idempotency_key' => 'test-exit-valued',
        ])->assertCreated();

        $balance = StockBalance::query()
            ->where('product_id', $product->id)
            ->where('warehouse_id', $warehouseId)
            ->whereNull('location_id')
            ->firstOrFail();

        $this->assertSame(7, (int) $balance->quantity);
        $this->assertSame(0, (int) $balance->valued_quantity);
        $this->assertNull($balance->average_cost);
        $this->assertSame(7, (int) $product->fresh()->stock);
    }

    public function test_transfer_only_moves_valued_quantity_and_cost(): void
    {
        $product = Product::factory()->create([
            'name' => 'Stock transféré valorisé',
            'price' => 100,
            'stock' => 10,
        ]);
        $fromWarehouseId = $this->defaultWarehouseId();
        $toWarehouseId = (int) Warehouse::query()->where('code', 'MEK')->value('id');

        Sanctum::actingAs($this->admin());

        $this->postJson('/api/admin/stock/receptions', [
            'warehouse_id' => $fromWarehouseId,
            'reference_number' => 'REC-VAL-003',
            'received_at' => '2026-12-01 10:00:00',
            'items' => [
                ['product_id' => $product->id, 'quantity' => 5, 'unit_cost' => 20],
            ],
            'idempotency_key' => 'test-reception-valued-transfer',
        ])->assertCreated();

        $this->postJson('/api/admin/stock/movements', [
            'movement_type' => 'transfer',
            'product_id' => $product->id,
            'warehouse_id' => $fromWarehouseId,
            'destination_warehouse_id' => $toWarehouseId,
            'quantity' => 8,
            'idempotency_key' => 'test-transfer-valued',
        ])->assertCreated();

        $source = StockBalance::query()
            ->where('product_id', $product->id)
            ->where('warehouse_id', $fromWarehouseId)
            ->whereNull('location_id')
            ->firstOrFail();
        $destination = StockBalance::query()
            ->where('product_id', $product->id)
            ->where('warehouse_id', $toWarehouseId)
            ->whereNull('location_id')
            ->firstOrFail();

        $this->assertSame(7, (int) $source->quantity);
        $this->assertSame(0, (int) $source->valued_quantity);
        $this->assertNull($source->average_cost);
        $this->assertSame(8, (int) $destination->quantity);
        $this->assertSame(5, (int) $destination->valued_quantity);
        $this->assertEqualsWithDelta(20.0, (float) $destination->average_cost, 0.0001);
        $this->assertSame(15, (int) $product->fresh()->stock);

        $this->assertEqualsWithDelta(20.0, (float) DB::table('stock_movements')
            ->where('idempotency_key', 'test-transfer-valued')
            ->value('unit_cost'), 0.0001);
        $this->assertEqualsWithDelta(20.0, (float) DB::table('stock_movements')
            ->where('idempotency_key', 'test-transfer-valued:in')
            ->value('unit_cost'), 0.0001);
    }

    private function admin(): User
    {
        return User::factory()->create(['role' => 'admin']);
    }

    private function defaultWarehouseId(): int
    {
        return (int) Warehouse::query()->where('is_default', true)->value('id');
    }

    private function rawProduct(string $name, int $stock): int
    {
        return (int) DB::table('products')->insertGetId([
            'name' => $name,
            'slug' => Str::slug($name).'-'.Str::lower(Str::random(6)),
            'description' => 'Produit historique',
            'price' => 100,
            'stock' => $stock,
            'reference' => 'REF-'.Str::upper(Str::random(8)),
            'brand' => 'Marque historique',
            'image' => null,
            'is_active' => true,
            'created_at' => '2026-09-01 10:00:00',
            'updated_at' => '2026-09-01 10:00:00',
        ]);
    }

    private function runBackfill(): void
    {
        $paths = glob(database_path('migrations/*_backfill_stock_from_existing_data.php'));

        if ($paths === false || $paths === []) {
            throw new \RuntimeException('Migration de backfill introuvable.');
        }

        $migration = require $paths[0];
        $migration->up();
    }

    private function runBackfillDown(): void
    {
        $paths = glob(database_path('migrations/*_backfill_stock_from_existing_data.php'));

        if ($paths === false || $paths === []) {
            throw new \RuntimeException('Migration de backfill introuvable.');
        }

        $migration = require $paths[0];
        $migration->down();
    }

    private function runReturnedQuantityMigrationDown(): void
    {
        $paths = glob(database_path('migrations/*_add_returned_quantity_to_order_and_pos_items.php'));

        if ($paths === false || $paths === []) {
            throw new \RuntimeException('Migration returned_quantity introuvable.');
        }

        $migration = require $paths[0];
        $migration->down();
    }
}
