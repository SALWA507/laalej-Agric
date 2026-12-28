<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\Product;
use App\Models\StockMovement;
use App\Models\Supplier;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ProductController extends Controller
{
    private const LOW_STOCK_THRESHOLD = 10;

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

    // Catalogue administrateur : tous les produits, actifs ou non, avec stock r├⌐el.
    public function adminIndex(Request $request)
    {
        $stockTotalsSql = '(SELECT product_id, COALESCE(SUM(quantity), 0) as total_stock FROM stock_balances GROUP BY product_id) as stock_totals';
        $stockSql = 'COALESCE(stock_totals.total_stock, 0)';
        $lowStockThresholdSql = $this->lowStockThresholdSql();

        $query = Product::query()
            ->leftJoin(DB::raw($stockTotalsSql), 'stock_totals.product_id', '=', 'products.id')
            ->with([
                'category:id,name',
                'images:id,product_id,image,sort_order',
                'stockBalances' => function ($query) {
                    $query
                        ->with([
                            'warehouse:id,name,code',
                            'location:id,name,code',
                        ])
                        ->orderBy('warehouse_id')
                        ->orderBy('location_id');
                },
            ]);

        if ($request->filled('search')) {
            $search = trim((string) $request->input('search'));

            $query->where(function (Builder $query) use ($search): void {
                $query->where('name', 'like', "%{$search}%")
                    ->orWhere('reference', 'like', "%{$search}%")
                    ->orWhere('brand', 'like', "%{$search}%");
            });
        }

        if ($request->filled('brand')) {
            $query->where('brand', $request->input('brand'));
        }

        if ($request->filled('category_id')) {
            $query->where('category_id', (int) $request->input('category_id'));
        }

        $status = (string) $request->input('status', '');

        if ($status === 'active') {
            $query->where('is_active', true);
        } elseif ($status === 'inactive') {
            $query->where('is_active', false);
        } elseif ($status === 'in_stock') {
            $query->whereRaw($stockSql.' > '.$lowStockThresholdSql);
        } elseif ($status === 'low_stock') {
            $query->whereRaw($stockSql.' > ?', [0])
                ->whereRaw($stockSql.' <= '.$lowStockThresholdSql);
        } elseif ($status === 'out_of_stock') {
            $query->whereRaw($stockSql.' <= ?', [0]);
        }

        $perPage = min(
            max((int) $request->input('per_page', 10), 1),
            100
        );

        $paginator = $query->orderBy('name')->paginate($perPage);

        $paginator->getCollection()->transform(
            fn (Product $product): array => $this->adminProductRow($product)
        );

        $brands = Product::query()
            ->whereNotNull('brand')
            ->where('brand', '!=', '')
            ->distinct()
            ->orderBy('brand')
            ->pluck('brand')
            ->all();

        $categories = Category::query()
            ->orderBy('name')
            ->get(['id', 'name']);

        $suppliers = Supplier::query()
            ->where('is_active', true)
            ->orderBy('name')
            ->get(['id', 'name']);

        return response()->json([
            'message' => 'Catalogue administrateur.',
            'data' => $paginator,
            'filters' => [
                'brands' => $brands,
                'categories' => $categories,
                'suppliers' => $suppliers,
            ],
            'summary' => $this->adminSummary($stockSql, $lowStockThresholdSql),
        ]);
    }

    // Afficher les d├⌐tails complets d'un produit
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

            // Nouveaux types et tarifs selon la quantit├⌐
            'variants' => function ($query) {
                $query->where('is_active', true)
                    ->orderBy('sort_order');
            },

            'variants.priceTiers' => function ($query) {
                $query->orderBy('min_quantity');
            },

            // Avis approuv├⌐s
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
            'discount_percentage' => ['sometimes', 'nullable', 'numeric', 'min:0', 'max:100'],
            'stock' => ['sometimes', 'integer', 'min:0'],
            'min_stock' => ['sometimes', 'nullable', 'integer', 'min:0'],
            'reference' => ['nullable', 'string', 'max:255', 'unique:products,reference'],
            'brand' => ['required', 'string', 'max:255'],
            'subcategory' => ['nullable', 'string', 'max:255'],

            // Image principale
            'image' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
            'image_url' => ['nullable', 'string', 'max:2048'],

            // Informations supplAcmentaires
            'model_number' => ['nullable', 'string', 'max:255'],
            'warranty' => ['nullable', 'string', 'max:255'],
            'features' => ['nullable', 'array'],
            'features.*' => ['string'],
            'technical_specs' => ['nullable', 'array'],

            // Galerie : maximum 3 images supplAcmentaires
            'images' => ['nullable', 'array', 'max:3'],
            'images.*' => ['image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],

            // Relations
            'category_id' => ['nullable', 'exists:categories,id'],
            'supplier_id' => ['nullable', 'exists:suppliers,id'],

            'is_active' => ['sometimes', 'boolean'],
        ]);

        // G├⌐n├⌐rer le slug
        $validated['slug'] = $validated['slug']
            ?? Str::slug($validated['name']);

        // Enregistrer l'image principale
        $imageUrl = trim((string) ($validated['image_url'] ?? ''));
        $validated['image'] = $request->hasFile('image')
            ? $request->file('image')->store('products', 'public')
            : ($imageUrl !== '' ? $imageUrl : null);

        $initialStock = array_key_exists('stock', $validated)
            ? (int) $validated['stock']
            : null;

        unset($validated['stock']);
        unset($validated['images']);
        unset($validated['image_url']);
        if (! Product::hasMinStockColumn()) {
            unset($validated['min_stock']);
        }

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
                    'notes' => 'Stock initial saisi ├á la cr├⌐ation',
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
        // Calculer le nombre d'images supplAcmentaires disponibles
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
            'discount_percentage' => ['sometimes', 'nullable', 'numeric', 'min:0', 'max:100'],
            'stock' => ['sometimes', 'integer', 'min:0'],
            'min_stock' => ['sometimes', 'nullable', 'integer', 'min:0'],

            'reference' => [
                'nullable',
                'string',
                'max:255',
                Rule::unique('products', 'reference')->ignore($product->id),
            ],

            'brand' => ['nullable', 'string', 'max:255'],
            'subcategory' => ['nullable', 'string', 'max:255'],

            // Image principale
            'image' => [
                'sometimes',
                'nullable',
                'image',
                'mimes:jpg,jpeg,png,webp',
                'max:2048',
            ],
            'image_url' => ['sometimes', 'nullable', 'string', 'max:2048'],

            // Informations supplAcmentaires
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
        if (! Product::hasMinStockColumn()) {
            unset($validated['min_stock']);
        }

        // Ne pas modifier l'image principale sans nouveau fichier
        unset($validated['image']);

        // Remplacer l'image principale si une nouvelle est envoy├⌐e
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
                'product' => ['Ce produit poss├¿de un historique de stock et ne peut pas ├¬tre supprim├⌐.'],
            ]);
        }

        // Supprimer l'image principale
        if ($product->image) {
            Storage::disk('public')->delete($product->image);
        }

        // Supprimer les images suppl├⌐mentaires
        foreach ($product->images as $productImage) {
            Storage::disk('public')->delete($productImage->image);
        }

        $product->delete();

        return response()->json([
            'message' => 'Produit supprim├⌐ avec succ├¿s.',
        ]);
    }

    private function adminProductRow(Product $product): array
    {
        $balances = $product->stockBalances;
        $stock = $balances->isEmpty()
            ? (int) $product->stock
            : (int) $balances->sum('quantity');

        $stockLocations = $balances
            ->map(fn ($balance): array => [
                'warehouse_id' => $balance->warehouse_id === null ? null : (int) $balance->warehouse_id,
                'warehouse_name' => $balance->warehouse?->name,
                'warehouse_code' => $balance->warehouse?->code,
                'location_id' => $balance->location_id === null ? null : (int) $balance->location_id,
                'location_name' => $balance->location?->name,
                'location_code' => $balance->location?->code,
                'quantity' => (int) $balance->quantity,
            ])
            ->values()
            ->all();

        $primaryLocation = collect($stockLocations)
            ->first(fn (array $balance): bool => $balance['quantity'] > 0)
            ?? ($stockLocations[0] ?? null);

        $discountPercentage = max(
            0,
            min(100, (float) ($product->discount_percentage ?? 0))
        );
        $minStock = $this->minStockValue($product);

        return [
            'id' => (int) $product->id,
            'name' => $product->name,
            'slug' => $product->slug,
            'reference' => $product->reference,
            'brand' => $product->brand,
            'subcategory' => $product->subcategory,
            'description' => $product->description,
            'price' => (float) $product->price,
            'discount_percentage' => $discountPercentage,
            'discounted_price' => $product->discounted_price,
            'stock' => $stock,
            'min_stock' => $minStock,
            'stock_status' => $this->stockStatus($stock, $minStock),
            'is_active' => (bool) $product->is_active,
            'image' => $product->image,
            'image_url' => $product->image_url,
            'gallery' => $product->images
                ->map(fn ($image): array => [
                    'id' => (int) $image->id,
                    'image_url' => $image->image_url,
                ])
                ->values()
                ->all(),
            'category' => $product->category ? [
                'id' => (int) $product->category->id,
                'name' => $product->category->name,
            ] : null,
            'supplier' => $product->supplier ? [
                'id' => (int) $product->supplier->id,
                'name' => $product->supplier->name,
            ] : null,
            'supplier_id' => $product->supplier_id,
            'warehouse_name' => $primaryLocation['warehouse_name'] ?? null,
            'warehouse_code' => $primaryLocation['warehouse_code'] ?? null,
            'location_name' => $primaryLocation['location_name'] ?? null,
            'location_code' => $primaryLocation['location_code'] ?? null,
            'stock_locations' => $stockLocations,
            'model_number' => $product->model_number,
            'warranty' => $product->warranty,
            'features' => $product->features,
            'technical_specs' => $product->technical_specs,
            'created_at' => $product->created_at,
            'updated_at' => $product->updated_at,
        ];
    }

    private function stockStatus(int $quantity, ?int $minStock = null): string
    {
        $threshold = max(0, (int) ($minStock ?? self::LOW_STOCK_THRESHOLD));

        if ($quantity <= 0) {
            return 'out_of_stock';
        }

        if ($quantity <= $threshold) {
            return 'low_stock';
        }

        return 'in_stock';
    }

    private function adminSummary(string $stockSql, string $lowStockThresholdSql): array
    {
        $row = Product::query()
            ->leftJoin(
                DB::raw('(SELECT product_id, COALESCE(SUM(quantity), 0) as total_stock FROM stock_balances GROUP BY product_id) as stock_totals'),
                'stock_totals.product_id',
                '=',
                'products.id'
            )
            ->selectRaw(
                'COUNT(*) as total_products, '.
                'COALESCE(SUM(CASE WHEN products.is_active = 1 THEN 1 ELSE 0 END), 0) as active_products, '.
                'COALESCE(SUM(CASE WHEN products.is_active = 0 THEN 1 ELSE 0 END), 0) as inactive_products, '.
                'COALESCE(SUM(CASE WHEN '.$stockSql.' > 0 AND '.$stockSql.' <= '.$lowStockThresholdSql.' THEN 1 ELSE 0 END), 0) as low_stock_products, '.
                'COALESCE(SUM(CASE WHEN '.$stockSql.' <= 0 THEN 1 ELSE 0 END), 0) as out_of_stock_products'
            )
            ->first();

        return [
            'total_products' => (int) ($row->total_products ?? 0),
            'active_products' => (int) ($row->active_products ?? 0),
            'inactive_products' => (int) ($row->inactive_products ?? 0),
            'low_stock_products' => (int) ($row->low_stock_products ?? 0),
            'out_of_stock_products' => (int) ($row->out_of_stock_products ?? 0),
        ];
    }

    private function lowStockThresholdSql(): string
    {
        if (Product::hasMinStockColumn()) {
            return 'CAST(COALESCE(products.min_stock, '.self::LOW_STOCK_THRESHOLD.') AS SIGNED)';
        }

        return (string) self::LOW_STOCK_THRESHOLD;
    }

    private function minStockValue(Product $product): int
    {
        if (Product::hasMinStockColumn()) {
            return max(0, (int) ($product->min_stock ?? self::LOW_STOCK_THRESHOLD));
        }

        return self::LOW_STOCK_THRESHOLD;
    }

    // R├⌐cup├⌐rer les marques partenaires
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

    // Afficher les produits en promotion
    public function promotions()
    {
        $products = Product::with(['category', 'images'])
            ->where('is_active', true)
            ->where('discount_percentage', '>', 0)
            ->latest()
            ->paginate(12);

        return response()->json($products);
    }

}
