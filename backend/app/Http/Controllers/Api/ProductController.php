<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\StockMovement;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ProductController extends Controller
{
    // Liste des produits avec recherche et filtres
    public function index(Request $request)
    {
        $query = Product::with(['category', 'images'])
            ->where('is_active', true);

        // Recherche
        if ($request->filled('search')) {
            $search = $request->input('search');

            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('reference', 'like', "%{$search}%")
                    ->orWhere('brand', 'like', "%{$search}%");
            });
        }

        // Filtres
        if ($request->filled('brand')) {
            $query->where('brand', $request->input('brand'));
        }

        if ($request->filled('category_id')) {
            $query->where('category_id', $request->input('category_id'));
        }

        if ($request->filled('subcategory')) {
            $query->where('subcategory', $request->input('subcategory'));
        }

        if ($request->filled('min_price')) {
            $query->where('price', '>=', $request->input('min_price'));
        }

        if ($request->filled('max_price')) {
            $query->where('price', '<=', $request->input('max_price'));
        }

        // Promotions uniquement
        if ($request->boolean('on_sale')) {
            $query->where('discount_percentage', '>', 0);
        }

        $query->latest();

        $perPage = min(
            max((int) $request->input('per_page', 12), 1),
            50
        );

        return response()->json($query->paginate($perPage));
    }

    // Afficher les détails complets d'un produit
    public function show(Product $product)
    {
        abort_unless($product->is_active, 404);

        $product->load([
            'category',
            'images',
            'supplier',
            'services',
            'attributes',
            'shipping',
            'customizations',

            // Nouveaux types et tarifs selon la quantité
            'variants' => function ($query) {
                $query->where('is_active', true)
                    ->orderBy('sort_order');
            },

            'variants.priceTiers' => function ($query) {
                $query->orderBy('min_quantity');
            },

            // Avis approuvés
            'reviews' => function ($query) {
                $query->where('is_approved', true)
                    ->with('user');
            },

            // Sections de description actives
            'descriptionSections' => function ($query) {
                $query->where('is_active', true);
            },
        ]);

        return response()->json($product);
    }

    // Ajouter un produit
    public function store(Request $request)
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'slug' => ['nullable', 'string', 'max:255', 'unique:products,slug'],
            'description' => ['nullable', 'string'],
            'price' => ['required', 'numeric', 'min:0'],
            'stock' => ['sometimes', 'integer', 'min:0'],
            'reference' => ['nullable', 'string', 'max:255', 'unique:products,reference'],
            'brand' => ['nullable', 'string', 'max:255'],

            // Image principale
            'image' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],

            // Informations supplémentaires
            'model_number' => ['nullable', 'string', 'max:255'],
            'warranty' => ['nullable', 'string', 'max:255'],
            'features' => ['nullable', 'array'],
            'features.*' => ['string'],
            'technical_specs' => ['nullable', 'array'],

            // Galerie : maximum 3 images supplémentaires
            'images' => ['nullable', 'array', 'max:3'],
            'images.*' => ['image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],

            // Relations
            'category_id' => ['nullable', 'exists:categories,id'],
            'supplier_id' => ['nullable', 'exists:suppliers,id'],

            'is_active' => ['sometimes', 'boolean'],
        ]);

        // Générer le slug
        $validated['slug'] = $validated['slug']
            ?? Str::slug($validated['name']);

        // Enregistrer l'image principale
        $validated['image'] = $request->hasFile('image')
            ? $request->file('image')->store('products', 'public')
            : null;

        $initialStock = array_key_exists('stock', $validated)
            ? (int) $validated['stock']
            : null;

        unset($validated['stock']);
        unset($validated['images']);

        $galleryImages = $request->file('images', []);

        $product = DB::transaction(function () use ($validated, $galleryImages, $initialStock, $request): Product {
            $product = Product::create($validated);

            foreach ($galleryImages as $index => $image) {
                $path = $image->store('products', 'public');

                $product->images()->create([
                    'image' => $path,
                    'sort_order' => $index,
                ]);
            }

            if ($initialStock !== null && $initialStock > 0) {
                StockMovement::recordIn($product, StockMovement::defaultWarehouseId(), $initialStock, [
                    'idempotency_key' => 'product_create:'.$product->id,
                    'user_id' => $request->user()->id,
                    'notes' => 'Stock initial saisi à la création',
                ]);
            }

            return $product;
        });

        return response()->json(
            $product->fresh()->load(['category', 'images', 'supplier']),
            201
        );
    }

    // Modifier un produit
    public function update(Request $request, Product $product)
    {
        // Calculer le nombre d'images supplémentaires disponibles
        $existingGalleryCount = $product->images()->count();
        $remainingGallerySlots = max(0, 3 - $existingGalleryCount);

        $validated = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:255'],

            'slug' => [
                'sometimes',
                'required',
                'string',
                'max:255',
                Rule::unique('products', 'slug')->ignore($product->id),
            ],

            'description' => ['nullable', 'string'],
            'price' => ['sometimes', 'required', 'numeric', 'min:0'],
            'stock' => ['sometimes', 'integer', 'min:0'],

            'reference' => [
                'nullable',
                'string',
                'max:255',
                Rule::unique('products', 'reference')->ignore($product->id),
            ],

            'brand' => ['nullable', 'string', 'max:255'],

            // Image principale
            'image' => [
                'sometimes',
                'nullable',
                'image',
                'mimes:jpg,jpeg,png,webp',
                'max:2048',
            ],

            // Informations supplémentaires
            'model_number' => ['nullable', 'string', 'max:255'],
            'warranty' => ['nullable', 'string', 'max:255'],
            'features' => ['nullable', 'array'],
            'features.*' => ['string'],
            'technical_specs' => ['nullable', 'array'],

            // Galerie
            'images' => [
                'nullable',
                'array',
                'max:'.$remainingGallerySlots,
            ],

            'images.*' => [
                'image',
                'mimes:jpg,jpeg,png,webp',
                'max:2048',
            ],

            // Relations
            'category_id' => [
                'sometimes',
                'nullable',
                'exists:categories,id',
            ],

            'supplier_id' => [
                'sometimes',
                'nullable',
                'exists:suppliers,id',
            ],

            'is_active' => ['sometimes', 'boolean'],
        ]);

        $targetStock = array_key_exists('stock', $validated)
            ? (int) $validated['stock']
            : null;

        unset($validated['stock']);
        unset($validated['images']);

        // Ne pas modifier l'image principale sans nouveau fichier
        unset($validated['image']);

        // Remplacer l'image principale si une nouvelle est envoyée
        if ($request->hasFile('image')) {
            $newImagePath = $request->file('image')
                ->store('products', 'public');

            if ($product->image) {
                Storage::disk('public')->delete($product->image);
            }

            $validated['image'] = $newImagePath;
        }

        $galleryImages = $request->file('images', []);

        DB::transaction(function () use ($product, $validated, $galleryImages, $targetStock, $request): void {
            $lockedProduct = Product::query()
                ->whereKey($product->id)
                ->lockForUpdate()
                ->firstOrFail();

            $lockedProduct->update($validated);

            $lastOrder = $lockedProduct->images()->max('sort_order') ?? -1;

            foreach ($galleryImages as $index => $image) {
                $path = $image->store('products', 'public');

                $lockedProduct->images()->create([
                    'image' => $path,
                    'sort_order' => $lastOrder + $index + 1,
                ]);
            }

            if ($targetStock !== null) {
                $currentStock = (int) $lockedProduct->fresh()->stock;
                $delta = $targetStock - $currentStock;
                $warehouseId = StockMovement::defaultWarehouseId();

                if ($delta < 0) {
                    $availableStock = StockMovement::availableQuantity($lockedProduct, $warehouseId);

                    if ($availableStock < abs($delta)) {
                        throw ValidationException::withMessages([
                            'stock' => ['Stock insuffisant dans l’entrepôt par défaut. Quantité disponible : '.$availableStock.'.'],
                        ]);
                    }
                }

                if ($delta !== 0) {
                    StockMovement::recordAdjustment(
                        $lockedProduct,
                        $warehouseId,
                        $delta > 0 ? StockMovement::DIRECTION_IN : StockMovement::DIRECTION_OUT,
                        abs($delta),
                        [
                            'reason' => 'Ajustement depuis la fiche produit',
                            'user_id' => $request->user()->id,
                            'idempotency_key' => 'product_update:'.$lockedProduct->id.':'.Str::uuid()->toString(),
                        ]
                    );
                }
            }
        });

        return response()->json(
            $product->fresh()->load(['category', 'images', 'supplier'])
        );
    }

    // Supprimer un produit
    public function destroy(Product $product)
    {
        if (
            $product->stockMovements()->exists()
            || $product->stockBalances()->exists()
            || $product->stockAdjustments()->exists()
            || $product->supplierReceptionItems()->exists()
        ) {
            throw ValidationException::withMessages([
                'product' => ['Ce produit possède un historique de stock et ne peut pas être supprimé.'],
            ]);
        }

        // Supprimer l'image principale
        if ($product->image) {
            Storage::disk('public')->delete($product->image);
        }

        // Supprimer les images supplémentaires
        foreach ($product->images as $productImage) {
            Storage::disk('public')->delete($productImage->image);
        }

        $product->delete();

        return response()->json([
            'message' => 'Produit supprimé avec succès.',
        ]);
    }

    // Récupérer les marques partenaires
    public function brands()
    {
        $brands = Product::query()
            ->where('is_active', true)
            ->whereNotNull('brand')
            ->where('brand', '!=', '')
            ->select('brand')
            ->distinct()
            ->orderBy('brand')
            ->pluck('brand');

        return response()->json($brands);
    }
}
