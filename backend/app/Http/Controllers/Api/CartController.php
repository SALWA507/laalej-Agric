<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CartItem;
use App\Models\Product;
use Illuminate\Http\Request;

class CartController extends Controller
{
    // Calculer le prix apr├¿s r├⌐duction
    private function getDiscountedPrice(Product $product): float
    {
        $price = (float) $product->price;
        $discount = (float) ($product->discount_percentage ?? 0);

        $discount = max(0, min(100, $discount));

        return round($price - ($price * $discount / 100), 2);
    }

    // Afficher le panier de l'utilisateur connect├⌐
    public function index(Request $request)
    {
        $cartItems = CartItem::with('product.category')
            ->where('user_id', $request->user()->id)
            ->latest()
            ->get();

        foreach ($cartItems as $item) {
            if (! $item->product) {
                continue;
            }

            $product = $item->product;

            $originalPrice = (float) $product->price;
            $discountPercentage = (float) ($product->discount_percentage ?? 0);
            $unitPrice = $this->getDiscountedPrice($product);

            $item->setAttribute('original_price', $originalPrice);
            $item->setAttribute('discount_percentage', $discountPercentage);
            $item->setAttribute('unit_price', $unitPrice);
            $item->setAttribute(
                'line_total',
                round($unitPrice * $item->quantity, 2)
            );
        }

        return response()->json([
            'data' => $cartItems,
            'total_quantity' => $cartItems->sum('quantity'),
            'subtotal' => round($cartItems->sum('line_total'), 2),
        ]);
    }

    // Ajouter un produit au panier
    public function store(Request $request, Product $product)
    {
        $validated = $request->validate([
            'quantity' => ['nullable', 'integer', 'min:1'],
        ]);

        if (! $product->is_active) {
            return response()->json([
                'message' => 'Ce produit nΓÇÖest pas disponible.',
            ], 422);
        }

        $quantity = $validated['quantity'] ?? 1;

        $cartItem = CartItem::firstOrNew([
            'user_id' => $request->user()->id,
            'product_id' => $product->id,
        ]);

        $newQuantity = ($cartItem->exists ? $cartItem->quantity : 0) + $quantity;

        if ($newQuantity > $product->stock) {
            return response()->json([
                'message' => 'Stock insuffisant.',
            ], 422);
        }

        $cartItem->quantity = $newQuantity;
        $cartItem->save();

        return response()->json([
            'message' => 'Produit ajout├⌐ au panier avec succ├¿s.',
            'data' => $cartItem->load('product.category'),
        ], 201);
    }

    // Modifier la quantit├⌐ d'un produit
    public function update(Request $request, Product $product)
    {
        $validated = $request->validate([
            'quantity' => ['required', 'integer', 'min:1'],
        ]);

        if (! $product->is_active) {
            return response()->json([
                'message' => 'Ce produit nΓÇÖest pas disponible.',
            ], 422);
        }

        if ($validated['quantity'] > $product->stock) {
            return response()->json([
                'message' => 'Stock insuffisant.',
            ], 422);
        }

        $cartItem = CartItem::where('user_id', $request->user()->id)
            ->where('product_id', $product->id)
            ->first();

        if (! $cartItem) {
            return response()->json([
                'message' => 'Produit introuvable dans le panier.',
            ], 404);
        }

        $cartItem->update([
            'quantity' => $validated['quantity'],
        ]);

        return response()->json([
            'message' => 'Quantit├⌐ modifi├⌐e avec succ├¿s.',
            'data' => $cartItem->load('product.category'),
        ]);
    }

    // Supprimer un produit du panier
    public function destroy(Request $request, Product $product)
    {
        $deleted = CartItem::where('user_id', $request->user()->id)
            ->where('product_id', $product->id)
            ->delete();

        if (! $deleted) {
            return response()->json([
                'message' => 'Produit introuvable dans le panier.',
            ], 404);
        }

        return response()->json([
            'message' => 'Produit supprim├⌐ du panier avec succ├¿s.',
        ]);
    }
}
