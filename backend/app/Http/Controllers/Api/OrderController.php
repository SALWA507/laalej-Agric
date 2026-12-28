<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CartItem;
use App\Models\Notification;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\Setting;
use App\Models\StockMovement;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class OrderController extends Controller
{
    private const LOW_STOCK_THRESHOLD = 10;

    /**
     * Afficher les commandes du client connecté.
     */
    public function index(Request $request)
    {
        $perPage = min(
            max((int) $request->input('per_page', 10), 1),
            100
        );

        $query = Order::with('items.product')
            ->where('user_id', $request->user()->id);

        if ($request->filled('order_number')) {
            $orderNumber = Str::upper(trim((string) $request->input('order_number')));

            if (! preg_match('/^LA-[A-Z0-9]{4,12}$/', $orderNumber)) {
                return response()->json([
                    'current_page' => 1,
                    'data' => [],
                    'per_page' => $perPage,
                    'total' => 0,
                ]);
            }

            $query->where('order_number', $orderNumber);
        }

        return response()->json($query->latest()->paginate($perPage));
    }

    /**
     * Afficher le détail d'une commande.
     */
    public function show(Request $request, Order $order)
    {
        if ((int) $order->user_id !== (int) $request->user()->id) {
            return response()->json([
                'message' => 'Commande introuvable.',
            ], 404);
        }

        return response()->json($order->load('items.product'));
    }

    /**
     * Calculer les frais de livraison.
     */
    private function resolveShippingCost(float $subtotal): float
    {
        $settings = Setting::instance();

        $threshold = $settings->free_shipping_threshold;

        // Si le seuil n'est pas configuré, la livraison est gratuite.
        if ($threshold === null || $threshold === '') {
            return 0.0;
        }

        // Livraison gratuite lorsque le seuil est atteint.
        if ($subtotal >= (float) $threshold) {
            return 0.0;
        }

        // Aucun tarif fixe de livraison n'est défini dans les settings.
        return 0.0;
    }

    /**
     * Créer une commande à partir du panier.
     */
    public function store(Request $request)
    {
        $validated = $request->validate([
            'first_name' => ['required', 'string', 'max:255'],
            'last_name' => ['required', 'string', 'max:255'],
            'phone' => ['required', 'string', 'max:30'],
            'email' => ['nullable', 'email', 'max:255'],
            'address' => ['required', 'string', 'max:1000'],
            'city' => ['required', 'string', 'max:255'],
            'postal_code' => ['nullable', 'string', 'max:20'],
            'payment_method' => [
                'required',
                'string',
                'in:cash_on_delivery,bank_transfer',
            ],
        ]);

        $user = $request->user();

        $order = DB::transaction(function () use ($user, $validated) {
            $cartItems = CartItem::with('product')
                ->where('user_id', $user->id)
                ->lockForUpdate()
                ->get();

            if ($cartItems->isEmpty()) {
                throw ValidationException::withMessages([
                    'cart' => ['Votre panier est vide.'],
                ]);
            }

            $defaultWarehouseId = StockMovement::defaultWarehouseId();
            $subtotal = 0;
            $orderLines = [];

            foreach ($cartItems as $cartItem) {
                $product = $cartItem->product;

                if (! $product || ! $product->is_active) {
                    throw ValidationException::withMessages([
                        'cart' => [
                            "Un produit de votre panier n'est plus disponible.",
                        ],
                    ]);
                }

                $lockedProduct = Product::whereKey($product->id)
                    ->lockForUpdate()
                    ->first();

                if (! $lockedProduct || ! $lockedProduct->is_active) {
                    throw ValidationException::withMessages([
                        'cart' => [
                            "Un produit de votre panier n'est plus disponible.",
                        ],
                    ]);
                }

                $availableStock = StockMovement::availableQuantity(
                    $lockedProduct,
                    $defaultWarehouseId
                );

                if ($cartItem->quantity > $availableStock) {
                    throw ValidationException::withMessages([
                        'stock' => [
                            'Stock insuffisant pour : '.$lockedProduct->name.
                            '. Quantité disponible : '.$availableStock.'.',
                        ],
                    ]);
                }

                $discount = max(
                    0,
                    min(100, (float) ($lockedProduct->discount_percentage ?? 0))
                );

                $unitPrice = round(
                    (float) $lockedProduct->price * (1 - $discount / 100),
                    2
                );

                $lineTotal = round(
                    $unitPrice * $cartItem->quantity,
                    2
                );

                $subtotal += $lineTotal;

                $orderLines[] = [
                    'product' => $lockedProduct,
                    'quantity' => $cartItem->quantity,
                    'unit_price' => $unitPrice,
                    'line_total' => $lineTotal,
                ];
            }

            $subtotal = round($subtotal, 2);
            $shippingCost = $this->resolveShippingCost($subtotal);
            $total = round($subtotal + $shippingCost, 2);

            $order = Order::create([
                'user_id' => $user->id,
                'order_number' => 'LA-'.strtoupper(Str::random(8)),
                'status' => 'pending',

                'subtotal' => $subtotal,
                'shipping_cost' => $shippingCost,
                'total' => $total,

                'payment_method' => $validated['payment_method'],
                'payment_status' => 'pending',

                'shipping_name' => trim(
                    $validated['first_name'].' '.$validated['last_name']
                ),
                'shipping_phone' => $validated['phone'],
                'shipping_email' => $validated['email'] ?? null,
                'shipping_address' => $validated['address'],
                'shipping_city' => $validated['city'],
                'shipping_postal_code' => $validated['postal_code'] ?? null,
                'notes' => null,
            ]);

            foreach ($orderLines as $line) {
                $orderItem = $order->items()->create([
                    'product_id' => $line['product']->id,
                    'product_name' => $line['product']->name,
                    'product_reference' => $line['product']->reference,
                    'quantity' => $line['quantity'],
                    'unit_price' => $line['unit_price'],
                    'line_total' => $line['line_total'],
                ]);

                StockMovement::recordOut(
                    $line['product'],
                    $defaultWarehouseId,
                    (int) $line['quantity'],
                    [
                        'movement_type' => StockMovement::TYPE_ORDER,
                        'unit_price' => $line['unit_price'],
                        'user_id' => $user->id,
                        'reference_type' => 'order',
                        'reference_id' => $order->id,
                        'document_number' => $order->order_number,
                        'idempotency_key' => 'order:'.$order->id.':item:'.$orderItem->id,
                        'happened_at' => now(),
                    ]
                );
            }

            Notification::createForOrder($order);

            CartItem::where('user_id', $user->id)->delete();

            return $order;
        }, 3);

        return response()->json([
            'message' => 'Votre commande a été créée avec succès.',
            'data' => $order->load('items.product'),
        ], 201);
    }

    /**
     * Modifier le statut d'une commande.
     */
    public function updateStatus(Request $request, Order $order)
    {
        $validated = $request->validate([
            'status' => [
                'required',
                'string',
                'in:pending,processing,shipped,delivered,cancelled',
            ],
        ]);

        $newStatus = $validated['status'];
        $userId = $request->user()->id;

        $updatedOrder = DB::transaction(function () use ($order, $newStatus, $userId) {
            $lockedOrder = Order::whereKey($order->id)
                ->lockForUpdate()
                ->firstOrFail();

            if (
                $lockedOrder->status === 'cancelled'
                && $newStatus !== 'cancelled'
            ) {
                throw ValidationException::withMessages([
                    'status' => [
                        'Une commande annulée ne peut pas être réactivée.',
                    ],
                ]);
            }

            if (
                $lockedOrder->status === 'delivered'
                && $newStatus === 'cancelled'
            ) {
                throw ValidationException::withMessages([
                    'status' => [
                        'Une commande livrée ne peut pas être annulée.',
                    ],
                ]);
            }

            if (
                $newStatus === 'cancelled'
                && $lockedOrder->status !== 'cancelled'
            ) {
                $this->restoreOrderStock(
                    $lockedOrder,
                    StockMovement::TYPE_ORDER_CANCELLATION,
                    'order_cancellation',
                    $userId
                );
            }

            $lockedOrder->update([
                'status' => $newStatus,
            ]);

            return $lockedOrder;
        }, 3);

        return response()->json([
            'message' => 'Le statut de la commande a été mis à jour.',
            'data' => $updatedOrder->fresh()->load([
                'user',
                'items.product',
            ]),
        ]);
    }

    /**
     * Modifier le statut du paiement.
     */
    public function updatePaymentStatus(Request $request, Order $order)
    {
        $validated = $request->validate([
            'payment_status' => [
                'required',
                'string',
                'in:pending,paid,failed,refunded',
            ],
        ]);

        $updatedOrder = DB::transaction(function () use ($order, $validated) {
            $lockedOrder = Order::whereKey($order->id)
                ->lockForUpdate()
                ->firstOrFail();

            $lockedOrder->update([
                'payment_status' => $validated['payment_status'],
            ]);

            return $lockedOrder;
        }, 3);

        $message = $validated['payment_status'] === 'refunded'
            ? "Le statut du paiement a été mis à jour. Aucun retour en stock automatique n'a été enregistré."
            : 'Le statut du paiement a été mis à jour.';

        return response()->json([
            'message' => $message,
            'data' => $updatedOrder->fresh()->load([
                'user',
                'items.product',
            ]),
        ]);
    }

    /**
     * Enregistrer un retour physique partiel ou total d'une commande.
     */
    public function returnItems(Request $request, Order $order): JsonResponse
    {
        $validated = $request->validate([
            'items' => ['required', 'array', 'min:1', 'max:100'],
            'items.*.order_item_id' => [
                'required',
                'integer',
                'distinct',
                'exists:order_items,id',
            ],
            'items.*.quantity' => [
                'required',
                'integer',
                'min:1',
                'max:100000',
            ],
            'idempotency_key' => ['required', 'string', 'max:150'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $userId = $request->user()->id;

        [$returnedOrder, $replayed] = DB::transaction(
            function () use ($order, $validated, $userId): array {
                $lockedOrder = Order::whereKey($order->id)
                    ->lockForUpdate()
                    ->firstOrFail();

                $orderItems = $lockedOrder->items()
                    ->lockForUpdate()
                    ->get()
                    ->keyBy('id');

                $warehouseId = StockMovement::defaultWarehouseId();
                $hasNewReturn = false;

                foreach ($validated['items'] as $line) {
                    $item = $orderItems->get((int) $line['order_item_id']);

                    if (! $item) {
                        throw ValidationException::withMessages([
                            'items' => [
                                "Une ligne de retour n'appartient pas à cette commande.",
                            ],
                        ]);
                    }

                    $movementKey = 'order_return:'.$lockedOrder->id.':'.
                        $item->id.':'.$validated['idempotency_key'];

                    $existingMovement = StockMovement::query()
                        ->where('idempotency_key', $movementKey)
                        ->first();

                    if ($existingMovement) {
                        StockMovement::assertSameOperation($existingMovement, [
                            'product_id' => (int) $item->product_id,
                            'warehouse_id' => $warehouseId,
                            'location_id' => null,
                            'movement_type' => StockMovement::TYPE_ORDER_RETURN,
                            'direction' => StockMovement::DIRECTION_IN,
                            'quantity' => (int) $line['quantity'],
                            'notes' => $validated['notes'] ?? null,
                        ]);

                        continue;
                    }

                    $quantity = (int) $line['quantity'];
                    $remainingQuantity = (int) $item->quantity -
                        (int) $item->returned_quantity;

                    if ($quantity > $remainingQuantity) {
                        throw ValidationException::withMessages([
                            'items' => [
                                'Quantité retournée supérieure au restant retournable pour '.
                                $item->product_name.'. Restant : '.$remainingQuantity.'.',
                            ],
                        ]);
                    }

                    $product = $item->product_id
                        ? Product::find($item->product_id)
                        : null;

                    if (! $product) {
                        throw ValidationException::withMessages([
                            'items' => [
                                'Le produit de la ligne '.$item->product_name.
                                " n'est plus disponible.",
                            ],
                        ]);
                    }

                    StockMovement::recordIn($product, $warehouseId, $quantity, [
                        'movement_type' => StockMovement::TYPE_ORDER_RETURN,
                        'unit_price' => $item->unit_price,
                        'user_id' => $userId,
                        'reference_type' => 'order',
                        'reference_id' => $lockedOrder->id,
                        'document_number' => $lockedOrder->order_number,
                        'idempotency_key' => $movementKey,
                        'notes' => $validated['notes'] ?? null,
                        'happened_at' => now(),
                    ]);

                    $item->increment('returned_quantity', $quantity);
                    $hasNewReturn = true;
                }

                return [$lockedOrder, ! $hasNewReturn];
            },
            3
        );

        return response()->json([
            'message' => $replayed
                ? 'Ce retour physique a déjà été enregistré.'
                : 'Le retour physique a été enregistré et le stock a été mis à jour.',
            'data' => $returnedOrder->fresh()->load([
                'user',
                'items.product',
            ]),
            'replayed' => $replayed,
        ]);
    }

    /**
     * Restaurer le stock d'une commande.
     */
    private function restoreOrderStock(
        Order $order,
        string $movementType,
        string $keyPrefix,
        int $userId
    ): void {
        $warehouseId = StockMovement::defaultWarehouseId();

        foreach ($order->items()->lockForUpdate()->get() as $item) {
            $remainingQuantity = max(
                0,
                (int) $item->quantity - (int) $item->returned_quantity
            );

            if ($remainingQuantity <= 0 || ! $item->product_id) {
                continue;
            }

            $product = Product::find($item->product_id);

            if (! $product) {
                continue;
            }

            StockMovement::recordIn($product, $warehouseId, $remainingQuantity, [
                'movement_type' => $movementType,
                'unit_price' => $item->unit_price,
                'user_id' => $userId,
                'reference_type' => 'order',
                'reference_id' => $order->id,
                'document_number' => $order->order_number,
                'idempotency_key' => $keyPrefix.':'.$order->id.':'.$item->id,
                'happened_at' => now(),
            ]);

            $item->update([
                'returned_quantity' => (int) $item->quantity,
            ]);
        }
    }

    /**
     * Afficher toutes les commandes pour l'administrateur.
     */
    public function adminIndex()
    {
        $orders = Order::with([
            'user',
            'items.product',
        ])
            ->latest()
            ->paginate(15);

        return response()->json($orders);
    }

    /**
     * Statistiques générales du dashboard administrateur.
     */
    public function adminStats(): JsonResponse
    {
        $now = Carbon::now();

        $monthStart = $now->copy()->startOfMonth();
        $nextMonthStart = $now->copy()->addMonth()->startOfMonth();
        $previousMonthStart = $now->copy()->subMonth()->startOfMonth();

        $monthlyOrders = Order::query()
            ->where('created_at', '>=', $monthStart)
            ->where('created_at', '<', $nextMonthStart);

        $monthlyRevenue = $this->applyRevenueRules(clone $monthlyOrders)->sum('total');

        $previousRevenue = $this->applyRevenueRules(
            Order::query()
                ->where('created_at', '>=', $previousMonthStart)
                ->where('created_at', '<', $monthStart)
        )->sum('total');

        $revenueGrowth = $previousRevenue > 0
            ? (($monthlyRevenue - $previousRevenue) / $previousRevenue) * 100
            : null;

        $startDate = $now->copy()->startOfYear();

        $dailyStats = $this->applyRevenueRules(Order::query())
            ->selectRaw(
                'DATE(created_at) as date, SUM(total) as revenue, COUNT(*) as orders'
            )
            ->whereBetween('created_at', [$startDate, $now])
            ->groupBy(DB::raw('DATE(created_at)'))
            ->orderBy('date')
            ->get()
            ->keyBy('date');

        $salesChart = [];

        $currentDate = $startDate->copy()->startOfDay();
        $lastDate = $now->copy()->startOfDay();

        while ($currentDate->lte($lastDate)) {
            $date = $currentDate->toDateString();
            $dayData = $dailyStats->get($date);

            $salesChart[] = [
                'date' => $date,
                'revenue' => round((float) ($dayData->revenue ?? 0), 2),
                'orders' => (int) ($dayData->orders ?? 0),
            ];

            $currentDate->addDay();
        }

        $products = Product::query()
            ->where('is_active', true);

        $stockQuantity = (clone $products)->sum('stock');

        $stockValue = (clone $products)
            ->selectRaw('COALESCE(SUM(price * stock), 0) as total')
            ->value('total');

        $stockAlerts = Product::query()
            ->where('is_active', true)
            ->where('stock', '<=', self::LOW_STOCK_THRESHOLD)
            ->orderBy('stock')
            ->take(5)
            ->get([
                'id',
                'name',
                'reference',
                'brand',
                'stock',
            ]);

        return response()->json([
            'monthly_revenue' => round((float) $monthlyRevenue, 2),
            'monthly_orders' => (clone $monthlyOrders)->count(),
            'monthly_pending_orders' => (clone $monthlyOrders)
                ->where('status', 'pending')
                ->count(),
            'revenue_growth' => $revenueGrowth !== null
                ? round($revenueGrowth, 1)
                : null,
            'stock_value' => round((float) $stockValue, 2),
            'stock_quantity' => (int) $stockQuantity,
            'stock_alerts' => $stockAlerts,
            'total_orders' => Order::count(),
            'pending_orders' => Order::where('status', 'pending')->count(),
            'processing_orders' => Order::where('status', 'processing')->count(),
            'shipped_orders' => Order::where('status', 'shipped')->count(),
            'delivered_orders' => Order::where('status', 'delivered')->count(),
            'cancelled_orders' => Order::where('status', 'cancelled')->count(),
            'revenue' => round(
                (float) $this->applyRevenueRules(Order::query())->sum('total'),
                2
            ),
            'sales_chart' => $salesChart,
            'recent_orders' => Order::with([
                'user',
                'items.product',
            ])
                ->latest()
                ->take(5)
                ->get(),
        ]);
    }

    /**
     * Vue d'ensemble du dashboard administrateur.
     */
    public function adminOverview(): JsonResponse
    {
        $now = Carbon::now();

        $monthStart = $now->copy()->startOfMonth();
        $nextMonthStart = $now->copy()->addMonth()->startOfMonth();
        $previousMonthStart = $now->copy()->subMonth()->startOfMonth();

        $monthlyOrders = Order::query()
            ->where('created_at', '>=', $monthStart)
            ->where('created_at', '<', $nextMonthStart);

        $monthlyAggregates = (clone $monthlyOrders)
            ->selectRaw(
                'COALESCE(SUM(CASE WHEN status != ? AND (payment_status IS NULL OR payment_status NOT IN (?, ?)) THEN total ELSE 0 END), 0) as revenue, COUNT(*) as orders, COALESCE(SUM(CASE WHEN status = ? THEN 1 ELSE 0 END), 0) as pending_orders',
                ['cancelled', 'failed', 'refunded', 'pending']
            )
            ->first();

        $monthlyRevenue = (float) ($monthlyAggregates->revenue ?? 0);
        $monthlyOrderCount = (int) ($monthlyAggregates->orders ?? 0);
        $monthlyPendingOrders = (int) ($monthlyAggregates->pending_orders ?? 0);

        $previousRevenue = $this->applyRevenueRules(
            Order::query()
                ->where('created_at', '>=', $previousMonthStart)
                ->where('created_at', '<', $monthStart)
        )->sum('total');

        $revenueGrowth = $previousRevenue > 0
            ? (($monthlyRevenue - $previousRevenue) / $previousRevenue) * 100
            : null;

        $stockAggregates = Product::query()
            ->where('is_active', true)
            ->selectRaw(
                'COALESCE(SUM(stock), 0) as quantity, COALESCE(SUM(price * stock), 0) as value, COALESCE(SUM(CASE WHEN stock <= ? THEN 1 ELSE 0 END), 0) as alert_count, COALESCE(SUM(CASE WHEN stock <= 0 THEN 1 ELSE 0 END), 0) as out_of_stock',
                [self::LOW_STOCK_THRESHOLD]
            )
            ->first();

        $stockQuantity = (int) ($stockAggregates->quantity ?? 0);
        $stockValue = (float) ($stockAggregates->value ?? 0);

        $alerts = Product::query()
            ->where('is_active', true)
            ->where('stock', '<=', self::LOW_STOCK_THRESHOLD)
            ->orderBy('stock')
            ->take(5)
            ->get([
                'id',
                'name',
                'reference',
                'brand',
                'stock',
            ])
            ->map(function (Product $product): array {
                return [
                    'id' => $product->id,
                    'name' => $product->name,
                    'reference' => $product->reference,
                    'brand' => $product->brand,
                    'stock' => (int) $product->stock,
                    'level' => (int) $product->stock <= 0 ? 'critical' : 'warning',
                ];
            });

        $alertCount = (int) ($stockAggregates->alert_count ?? 0);

        $recentOrders = Order::with([
            'user:id,name',
            'items',
        ])
            ->latest()
            ->take(5)
            ->get()
            ->map(function (Order $order): array {
                return [
                    'id' => $order->id,
                    'order_number' => $order->order_number,
                    'created_at' => $order->created_at?->toIso8601String(),
                    'customer_name' => $order->shipping_name ?: ($order->user?->name ?? 'Client'),
                    'customer_city' => $order->shipping_city,
                    'customer_phone' => $order->shipping_phone,
                    'customer_email' => $order->shipping_email,
                    'address' => $order->shipping_address,
                    'items_count' => (int) $order->items->sum('quantity'),
                    'total' => (float) $order->total,
                    'payment_method' => $order->payment_method,
                    'payment_status' => $order->payment_status,
                    'status' => $order->status,
                    'items' => $order->items
                        ->map(function (OrderItem $item): array {
                            return [
                                'name' => $item->product_name,
                                'quantity' => (int) $item->quantity,
                                'line_total' => (float) $item->line_total,
                            ];
                        })
                        ->values()
                        ->all(),
                ];
            });

        $toProcess = Order::whereIn('status', ['pending', 'processing'])->count();

        $outOfStock = (int) ($stockAggregates->out_of_stock ?? 0);

        return response()->json([
            'monthly_revenue' => round((float) $monthlyRevenue, 2),
            'monthly_orders' => $monthlyOrderCount,
            'monthly_pending_orders' => $monthlyPendingOrders,
            'revenue_growth' => $revenueGrowth !== null ? round($revenueGrowth, 1) : null,
            'stock_value' => round((float) $stockValue, 2),
            'stock_quantity' => (int) $stockQuantity,
            'stock_alerts' => $alerts,
            'stock_alert_count' => (int) $alertCount,
            'recent_orders' => $recentOrders,
            'activities' => [
                [
                    'label' => 'Commandes à traiter',
                    'value' => (int) $toProcess,
                    'tone' => 'red',
                ],
                [
                    'label' => 'Produits en rupture',
                    'value' => (int) $outOfStock,
                    'tone' => 'green',
                ],
            ],
            'years' => range($now->year, $now->year - 2),
            'updated_at' => $now->toIso8601String(),
        ]);
    }

    /**
     * Données du graphique administrateur.
     */
    public function adminChart(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'period' => ['sometimes', 'string', 'in:7d,30d,90d,year'],
            'year' => [
                'sometimes',
                'integer',
                'min:2000',
                'max:'.(Carbon::now()->year + 1),
            ],
        ]);

        $period = $validated['period'] ?? '30d';
        $now = Carbon::now();

        $labels = [];
        $revenueData = [];
        $ordersData = [];
        $selectedYear = null;

        if ($period === 'year') {
            $selectedYear = (int) ($validated['year'] ?? $now->year);
            $start = Carbon::create($selectedYear, 1, 1, 0, 0, 0);

            $end = $selectedYear === $now->year
                ? $now->copy()->endOfMonth()
                : Carbon::create($selectedYear, 12, 31, 23, 59, 59);

            $rows = $this->applyRevenueRules(Order::query())
                ->selectRaw(
                    "DATE_FORMAT(created_at, '%Y-%m') as period_key, SUM(total) as revenue, COUNT(*) as orders"
                )
                ->whereBetween('created_at', [$start, $end])
                ->groupBy('period_key')
                ->orderBy('period_key')
                ->get()
                ->keyBy('period_key');

            $frenchMonths = [
                'Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin',
                'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc',
            ];

            for ($month = 1; $month <= 12; $month++) {
                $key = sprintf('%s-%02d', $selectedYear, $month);
                $row = $rows->get($key);

                $labels[] = $frenchMonths[$month - 1];
                $revenueData[] = round((float) ($row->revenue ?? 0), 2);
                $ordersData[] = (int) ($row->orders ?? 0);
            }
        } else {
            $days = [
                '7d' => 7,
                '30d' => 30,
                '90d' => 90,
            ][$period];

            $start = Carbon::today()->subDays($days - 1)->startOfDay();
            $end = Carbon::today()->endOfDay();

            $rows = $this->applyRevenueRules(Order::query())
                ->selectRaw(
                    'DATE(created_at) as period_key, SUM(total) as revenue, COUNT(*) as orders'
                )
                ->whereBetween('created_at', [$start, $end])
                ->groupBy(DB::raw('DATE(created_at)'))
                ->orderBy('period_key')
                ->get()
                ->keyBy('period_key');

            $dayNames = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
            $cursor = $start->copy();

            while ($cursor->lte($end)) {
                $key = $cursor->toDateString();
                $row = $rows->get($key);

                $labels[] = $period === '7d'
                    ? $dayNames[(int) $cursor->format('w')]
                    : $cursor->format('d/m');

                $revenueData[] = round((float) ($row->revenue ?? 0), 2);
                $ordersData[] = (int) ($row->orders ?? 0);

                $cursor->addDay();
            }
        }

        return response()->json([
            'period' => $period,
            'year' => $selectedYear,
            'labels' => $labels,
            'series' => [
                [
                    'name' => 'Ventes',
                    'data' => $revenueData,
                ],
                [
                    'name' => 'Commandes',
                    'data' => $ordersData,
                ],
            ],
        ]);
    }

    /**
     * Règles de calcul du chiffre d'affaires.
     */
    private function applyRevenueRules(Builder $query): Builder
    {
        return $query
            ->where('status', '!=', 'cancelled')
            ->where(function (Builder $query): void {
                $query->whereNull('payment_status')
                    ->orWhereNotIn('payment_status', ['failed', 'refunded']);
            });
    }
}
