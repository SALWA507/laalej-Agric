
<?php

use App\Http\Controllers\Api\AddressController;
use App\Http\Controllers\Api\AdminCrmController;
use App\Http\Controllers\Api\AdminCustomerController;
use App\Http\Controllers\Api\AdminNotificationController;
use App\Http\Controllers\Api\AdminPosSaleController;
use App\Http\Controllers\Api\AdminPriceRequestController;
use App\Http\Controllers\Api\AdminSettingController;
use App\Http\Controllers\Api\AdminStockController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CartController;
use App\Http\Controllers\Api\CategoryController;
use App\Http\Controllers\Api\EquipmentController;
use App\Http\Controllers\Api\FavoriteController;
use App\Http\Controllers\Api\OrderController;
use App\Http\Controllers\Api\ProductController;
use App\Http\Controllers\Api\PublicSettingController;
use App\Http\Controllers\Api\StoreReviewController;
use App\Http\Controllers\PriceRequestController;
use App\Http\Controllers\ProfileController;
use App\Models\Product;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

// ==========================================
// AUTHENTIFICATION PUBLIQUE
// ==========================================

Route::post('/register', [AuthController::class, 'register']);
Route::post('/login', [AuthController::class, 'login']);

// ==========================================
// CATÃ‰GORIES PUBLIQUES
// ==========================================

Route::get('/categories', [CategoryController::class, 'index']);
Route::get('/categories/{category}', [CategoryController::class, 'show']);

// ==========================================
// PRODUITS PUBLICS
// ==========================================

Route::get('/products', [ProductController::class, 'index']);
Route::get('/products/{product}', [ProductController::class, 'show']);
Route::get('/settings/public', [PublicSettingController::class, 'show']);

// ==========================================
// PROMOTIONS PUBLIQUES
// ==========================================

Route::get('/promotions', function () {
    return response()->json(
        Product::with(['category', 'images'])
            ->where('is_active', true)
            ->where('discount_percentage', '>', 0)
            ->latest()
            ->paginate(12)
    );
});

// ==========================================
// MARQUES PARTENAIRES
// ==========================================

Route::get('/brands', [ProductController::class, 'brands']);

// ==========================================
// AVIS DU MAGASIN
// ==========================================

Route::get('/store-reviews', [StoreReviewController::class, 'index']);
Route::post('/store-reviews', [StoreReviewController::class, 'store']);

// ==========================================
// ROUTES PROTÃ‰GÃ‰ES
// ==========================================

Route::middleware('auth:sanctum')->group(function () {

    // ======================================
    // AUTHENTIFICATION
    // ======================================

    Route::post('/logout', [AuthController::class, 'logout']);

    Route::get('/user', function (Request $request) {
        return $request->user();
    });

    // ======================================
    // PROFIL & FACTURATION DU CLIENT
    // ======================================

    Route::put('/profile', [ProfileController::class, 'update']);

    // ======================================
    // FAVORIS DU CLIENT
    // ======================================

    Route::get('/favorites', [FavoriteController::class, 'index']);
    Route::post('/favorites/{product}', [FavoriteController::class, 'store']);
    Route::delete('/favorites/{product}', [FavoriteController::class, 'destroy']);

    // ======================================
    // PANIER DU CLIENT
    // ======================================

    Route::get('/cart', [CartController::class, 'index']);
    Route::post('/cart/{product}', [CartController::class, 'store']);
    Route::put('/cart/{product}', [CartController::class, 'update']);
    Route::delete('/cart/{product}', [CartController::class, 'destroy']);

    // ======================================
    // COMMANDES DU CLIENT
    // ======================================

    Route::get('/orders', [OrderController::class, 'index']);
    Route::get('/orders/{order}', [OrderController::class, 'show']);
    Route::post('/orders', [OrderController::class, 'store']);

    // ======================================
    // CARNET D'ADRESSES DU CLIENT
    // ======================================

    Route::get('/addresses', [AddressController::class, 'index']);
    Route::post('/addresses', [AddressController::class, 'store']);
    Route::put('/addresses/{id}', [AddressController::class, 'update']);
    Route::delete('/addresses/{id}', [AddressController::class, 'destroy']);

    Route::patch(
        '/addresses/{id}/default',
        [AddressController::class, 'setDefault']
    );

    // ======================================
    // DEMANDES DE PRIX DU CLIENT
    // ======================================

    Route::get('/price-requests', [PriceRequestController::class, 'index']);
    Route::post('/price-requests', [PriceRequestController::class, 'store']);
    Route::get('/price-requests/{priceRequest}', [PriceRequestController::class, 'show']);
    Route::patch(
        '/price-requests/{priceRequest}/response',
        [PriceRequestController::class, 'respond']
    );

    // ======================================
    // Ã‰QUIPEMENTS AGRICOLES DU CLIENT
    // ======================================

    Route::get('/equipments', [EquipmentController::class, 'index']);
    Route::post('/equipments', [EquipmentController::class, 'store']);
    Route::get('/equipments/{equipment}', [EquipmentController::class, 'show']);
    Route::put('/equipments/{equipment}', [EquipmentController::class, 'update']);
    Route::patch('/equipments/{equipment}', [EquipmentController::class, 'update']);
    Route::delete('/equipments/{equipment}', [EquipmentController::class, 'destroy']);

    // ======================================
    // ROUTES ADMINISTRATEUR
    // ======================================

    Route::middleware('role:admin')->group(function () {

        // Gestion des catÃ©gories
        Route::post('/categories', [CategoryController::class, 'store']);
        Route::put('/categories/{category}', [CategoryController::class, 'update']);
        Route::delete('/categories/{category}', [CategoryController::class, 'destroy']);

        // Gestion des produits
        Route::get('/admin/products', [ProductController::class, 'adminIndex']);
        Route::post('/products', [ProductController::class, 'store']);
        Route::put('/products/{product}', [ProductController::class, 'update']);
        Route::patch('/products/{product}', [ProductController::class, 'update']);
        Route::delete('/products/{product}', [ProductController::class, 'destroy']);

        // ==================================
        // GESTION DES AVIS DU MAGASIN
        // ==================================

        Route::get('/admin/store-reviews', [AdminReviewController::class, 'index']);

        Route::patch(
            '/admin/store-reviews/{review}/approve',
            [AdminReviewController::class, 'approve']
        );

        Route::patch(
            '/admin/store-reviews/{review}/reject',
            [AdminReviewController::class, 'reject']
        );

        Route::delete(
            '/admin/store-reviews/{review}',
            [AdminReviewController::class, 'destroy']
        );

        // ==================================
        // DEMANDES DE DEVIS ADMIN
        // ==================================

        Route::get('/admin/price-requests', [AdminPriceRequestController::class, 'index']);
        Route::get('/admin/price-requests/export', [AdminPriceRequestController::class, 'export']);
        Route::get('/admin/price-requests/{priceRequest}', [AdminPriceRequestController::class, 'show']);

        Route::patch(
            '/admin/price-requests/{priceRequest}/reply',
            [AdminPriceRequestController::class, 'reply']
        );

        Route::patch(
            '/admin/price-requests/{priceRequest}/status',
            [AdminPriceRequestController::class, 'updateStatus']
        );

        // ==================================
        // CAISSE & VENTE DIRECTE AU COMPTOIR
        // ==================================

        Route::get('/admin/pos-sales/customers', [AdminPosSaleController::class, 'customers']);
        Route::get('/admin/pos-sales', [AdminPosSaleController::class, 'index']);
        Route::post('/admin/pos-sales', [AdminPosSaleController::class, 'store']);
        Route::get('/admin/pos-sales/{posSale}', [AdminPosSaleController::class, 'show']);
        Route::patch('/admin/pos-sales/{posSale}/cancel', [AdminPosSaleController::class, 'cancel']);
        Route::post('/admin/pos-sales/{posSale}/returns', [AdminPosSaleController::class, 'returns']);

        // ==================================
        // GESTION DES COMMANDES
        // ==================================

        Route::get('/admin/orders', [OrderController::class, 'adminIndex']);
        Route::get('/admin/dashboard', [OrderController::class, 'adminStats']);
        Route::get('/admin/dashboard/overview', [OrderController::class, 'adminOverview']);
        Route::get('/admin/dashboard/chart', [OrderController::class, 'adminChart']);

        Route::patch(
            '/admin/orders/{order}/status',
            [OrderController::class, 'updateStatus']
        );

        Route::patch(
            '/admin/orders/{order}/payment-status',
            [OrderController::class, 'updatePaymentStatus']
        );

        Route::post(
            '/admin/orders/{order}/returns',
            [OrderController::class, 'returnItems']
        );

        Route::get('/admin/stock/overview', [AdminStockController::class, 'overview']);
        Route::get('/admin/stock/alerts', [AdminStockController::class, 'alerts']);
        Route::get('/admin/stock/products', [AdminStockController::class, 'products']);
        Route::get('/admin/stock/movements', [AdminStockController::class, 'movements']);
        Route::post('/admin/stock/movements', [AdminStockController::class, 'storeMovement']);
        Route::get('/admin/stock/export', [AdminStockController::class, 'export']);

        Route::get('/admin/stock/warehouses', [AdminStockController::class, 'warehouses']);
        Route::post('/admin/stock/warehouses', [AdminStockController::class, 'storeWarehouse']);
        Route::put('/admin/stock/warehouses/{warehouse}', [AdminStockController::class, 'updateWarehouse']);
        Route::delete('/admin/stock/warehouses/{warehouse}', [AdminStockController::class, 'destroyWarehouse']);

        Route::get('/admin/stock/locations', [AdminStockController::class, 'locations']);
        Route::post('/admin/stock/locations', [AdminStockController::class, 'storeLocation']);
        Route::put('/admin/stock/locations/{location}', [AdminStockController::class, 'updateLocation']);
        Route::delete('/admin/stock/locations/{location}', [AdminStockController::class, 'destroyLocation']);

        Route::get('/admin/stock/suppliers', [AdminStockController::class, 'suppliers']);

        Route::get('/admin/stock/receptions', [AdminStockController::class, 'receptions']);
        Route::post('/admin/stock/receptions', [AdminStockController::class, 'storeReception']);
        Route::get('/admin/stock/receptions/{reception}', [AdminStockController::class, 'showReception']);

        Route::get('/admin/stock/adjustments', [AdminStockController::class, 'adjustments']);
        Route::post('/admin/stock/adjustments', [AdminStockController::class, 'storeAdjustment']);

        // ==================================
        // CRM & CUISINE INTERNE
        // ==================================
        Route::get('/admin/crm/overview', [AdminCrmController::class, 'overview']);
        Route::get('/admin/crm/meta', [AdminCrmController::class, 'meta']);

        Route::get('/admin/crm/tasks', [AdminCrmController::class, 'tasks']);
        Route::post('/admin/crm/tasks', [AdminCrmController::class, 'storeTask']);
        Route::get('/admin/crm/tasks/{task}', [AdminCrmController::class, 'showTask']);
        Route::put('/admin/crm/tasks/{task}', [AdminCrmController::class, 'updateTask']);
        Route::delete('/admin/crm/tasks/{task}', [AdminCrmController::class, 'destroyTask']);

        Route::get('/admin/crm/opportunities', [AdminCrmController::class, 'opportunities']);
        Route::post('/admin/crm/opportunities', [AdminCrmController::class, 'storeOpportunity']);
        Route::get('/admin/crm/opportunities/{opportunity}', [AdminCrmController::class, 'showOpportunity']);
        Route::put('/admin/crm/opportunities/{opportunity}', [AdminCrmController::class, 'updateOpportunity']);
        Route::delete('/admin/crm/opportunities/{opportunity}', [AdminCrmController::class, 'destroyOpportunity']);
        Route::post('/admin/crm/opportunities/{opportunity}/activities', [AdminCrmController::class, 'storeActivity']);

        // ==================================
        // CLIENTS & EXPLOITATIONS
        // ==================================
        Route::get('/admin/crm/customers-export', [AdminCustomerController::class, 'export']);
        Route::get('/admin/crm/customers', [AdminCustomerController::class, 'index']);
        Route::post('/admin/crm/customers', [AdminCustomerController::class, 'store']);
        Route::get('/admin/crm/customers/{customer}', [AdminCustomerController::class, 'show']);
        Route::put('/admin/crm/customers/{customer}', [AdminCustomerController::class, 'update']);
        Route::delete('/admin/crm/customers/{customer}', [AdminCustomerController::class, 'destroy']);
        Route::get('/admin/crm/customers/{customer}/360', [AdminCustomerController::class, 'fiche360']);

        // ==================================
        // PARAMÈTRES BOUTIQUE
        // ==================================
        Route::get('/admin/notifications', [AdminNotificationController::class, 'index']);
        Route::post('/admin/notifications/read-all', [AdminNotificationController::class, 'markAllRead']);
        Route::post('/admin/notifications/{notification}/read', [AdminNotificationController::class, 'markRead']);

        Route::get('/admin/settings', [AdminSettingController::class, 'show']);
        Route::put('/admin/settings', [AdminSettingController::class, 'update']);

    });

});
