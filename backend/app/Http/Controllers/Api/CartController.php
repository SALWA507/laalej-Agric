<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use App\Models\Product;
class CartController extends Controller
{
    public function index(Request $request)
    {
        $cartItems = $request->user()
            ->cartItems()
            ->with('product.category')
            ->get();

        return response()->json([
            'message' => 'Cart retrieved successfully',
            'data' => $cartItems,
        ]);
    }
    public function store(Request $request)
{
    $validated = $request->validate([
        'product_id' => 'required|exists:products,id',
        'quantity' => 'nullable|integer|min:1',
    ]);

    $product = Product::where('is_active', true)
        ->findOrFail($validated['product_id']);

    $quantity = $validated['quantity'] ?? 1;

    $cartItem = $request->user()
        ->cartItems()
        ->where('product_id', $product->id)
        ->first();

    $newQuantity = ($cartItem?->quantity ?? 0) + $quantity;

    if ($newQuantity > $product->stock) {
        return response()->json([
            'message' => 'Quantité demandée supérieure au stock disponible.',
            'available_stock' => $product->stock,
        ], 422);
    }

    if ($cartItem) {
        $cartItem->update([
            'quantity' => $newQuantity,
        ]);
    } else {
        $cartItem = $request->user()->cartItems()->create([
            'product_id' => $product->id,
            'quantity' => $quantity,
        ]);
    }

    return response()->json([
        'message' => 'Produit ajouté au panier avec succès.',
        'data' => $cartItem->load('product.category'),
    ], 201);
}
public function update(Request $request, $id)
{
    $validated = $request->validate([
        'quantity' => 'required|integer|min:1',
    ]);

    $cartItem = $request->user()
        ->cartItems()
        ->with('product')
        ->findOrFail($id);

    if ($validated['quantity'] > $cartItem->product->stock) {
        return response()->json([
            'message' => 'Quantité demandée supérieure au stock disponible.',
            'available_stock' => $cartItem->product->stock,
        ], 422);
    }

    $cartItem->update([
        'quantity' => $validated['quantity'],
    ]);

    return response()->json([
        'message' => 'Quantité modifiée avec succès.',
        'data' => $cartItem->load('product.category'),
    ]);
}
public function destroy(Request $request, $id)
{
    $cartItem = $request->user()
        ->cartItems()
        ->findOrFail($id);

    $cartItem->delete();

    return response()->json([
        'message' => 'Produit supprimé du panier avec succès.',
    ]);
}
}