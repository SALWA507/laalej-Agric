<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class FavoriteController extends Controller
{
    // Afficher les favoris de l'utilisateur connect├⌐
    public function index(Request $request)
    {
        $productIds = DB::table('favorites')
            ->where('user_id', $request->user()->id)
            ->pluck('product_id');

        $products = Product::whereIn('id', $productIds)->get();

        return response()->json([
            'data' => $products,
        ]);
    }

    // Ajouter un produit aux favoris
    public function store(Request $request, Product $product)
    {
        DB::table('favorites')->insertOrIgnore([
            'user_id' => $request->user()->id,
            'product_id' => $product->id,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return response()->json([
            'message' => 'Produit ajout├⌐ aux favoris.',
            'product_id' => $product->id,
        ]);
    }

    // Supprimer un produit des favoris
    public function destroy(Request $request, Product $product)
    {
        DB::table('favorites')
            ->where('user_id', $request->user()->id)
            ->where('product_id', $product->id)
            ->delete();

        return response()->json([
            'message' => 'Produit supprim├⌐ des favoris.',
            'product_id' => $product->id,
        ]);
    }
}
