<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use Illuminate\Http\Request;

class FavoriteController extends Controller
{
    // عرض جميع المنتجات المفضلة
    public function index(Request $request)
    {
        $favorites = $request->user()
            ->favorites()
            ->with('product.category')
            ->get();

        return response()->json([
            'message' => 'Favorites retrieved successfully.',
            'data' => $favorites,
        ]);
    }

    // إضافة منتج للمفضلة
    public function store(Request $request)
    {
        $validated = $request->validate([
            'product_id' => 'required|exists:products,id',
        ]);

        $product = Product::where('is_active', true)
            ->findOrFail($validated['product_id']);

        $favorite = $request->user()
            ->favorites()
            ->firstOrCreate([
                'product_id' => $product->id,
            ]);

        return response()->json([
            'message' => 'Produit ajouté aux favoris avec succès.',
            'data' => $favorite->load('product.category'),
        ], 201);
    }

    // حذف منتج من المفضلة
    public function destroy(Request $request, $productId)
    {
        $favorite = $request->user()
            ->favorites()
            ->where('product_id', $productId)
            ->firstOrFail();

        $favorite->delete();

        return response()->json([
            'message' => 'Produit supprimé des favoris avec succès.',
        ]);
    }
}
