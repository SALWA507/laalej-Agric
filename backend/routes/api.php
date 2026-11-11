
<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CategoryController;
use App\Http\Controllers\Api\FavoriteController;
use App\Http\Controllers\Api\ProductController;
use App\Http\Controllers\Api\CartController;
use App\Models\Product;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

// ==========================================
// AUTHENTIFICATION PUBLIQUE
// ==========================================

Route::post('/register', [AuthController::class, 'register']);
Route::post('/login', [AuthController::class, 'login']);


// ==========================================
// CATÉGORIES PUBLIQUES
// ==========================================

Route::get('/categories', [CategoryController::class, 'index']);
Route::get('/categories/{category}', [CategoryController::class, 'show']);


// ==========================================
// PRODUITS PUBLICS
// ==========================================

Route::get('/products', [ProductController::class, 'index']);
Route::get('/products/{product}', [ProductController::class, 'show']);


// ==========================================
// PROMOTIONS PUBLIQUES
// ==========================================

Route::get('/promotions', function () {
    return response()->json(
        Product::with('category')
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
// ROUTES PROTÉGÉES
// ==========================================

Route::middleware('auth:sanctum')->group(function () {

    // Déconnexion
    Route::post('/logout', [AuthController::class, 'logout']);

    // Informations utilisateur connecté
    Route::get('/user', function (Request $request) {
        return $request->user();
    });


    // ======================================
    // FAVORIS DU CLIENT
    // ======================================

    // Afficher les favoris
    Route::get('/favorites', [FavoriteController::class, 'index']);

    // Ajouter un produit aux favoris
    Route::post('/favorites/{product}', [FavoriteController::class, 'store']);

    // Supprimer un produit des favoris
    Route::delete('/favorites/{product}', [FavoriteController::class, 'destroy']);


    // ======================================
    // PANIER DU CLIENT
    // ======================================

    // Afficher le panier
    Route::get('/cart', [CartController::class, 'index']);

    // Ajouter un produit au panier
    Route::post('/cart/{product}', [CartController::class, 'store']);

    // Modifier la quantité
    Route::put('/cart/{product}', [CartController::class, 'update']);

    // Supprimer un produit du panier
    Route::delete('/cart/{product}', [CartController::class, 'destroy']);


    // ======================================
    // ROUTES ADMINISTRATEUR
    // ======================================

    Route::middleware('role:admin')->group(function () {

        // Gestion des catégories
        Route::post('/categories', [CategoryController::class, 'store']);
        Route::put('/categories/{category}', [CategoryController::class, 'update']);
        Route::delete('/categories/{category}', [CategoryController::class, 'destroy']);

        // Gestion des produits
        Route::post('/products', [ProductController::class, 'store']);
        Route::put('/products/{product}', [ProductController::class, 'update']);
        Route::patch('/products/{product}', [ProductController::class, 'update']);
        Route::delete('/products/{product}', [ProductController::class, 'destroy']);
    });
});
