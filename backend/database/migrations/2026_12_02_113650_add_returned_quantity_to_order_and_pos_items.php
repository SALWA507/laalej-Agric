<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('order_items', function (Blueprint $table): void {
            $table->unsignedInteger('returned_quantity')->default(0)->after('quantity');
        });

        Schema::table('pos_sale_items', function (Blueprint $table): void {
            $table->unsignedInteger('returned_quantity')->default(0)->after('quantity');
        });
    }

    public function down(): void
    {
        if (
            Schema::hasColumn('order_items', 'returned_quantity')
            && DB::table('order_items')->where('returned_quantity', '>', 0)->exists()
        ) {
            throw new RuntimeException('Impossible de supprimer les quantités retournées : des retours sont déjà enregistrés.');
        }

        if (
            Schema::hasColumn('pos_sale_items', 'returned_quantity')
            && DB::table('pos_sale_items')->where('returned_quantity', '>', 0)->exists()
        ) {
            throw new RuntimeException('Impossible de supprimer les quantités retournées : des retours sont déjà enregistrés.');
        }

        if (
            Schema::hasTable('stock_movements')
            && Schema::hasColumn('stock_movements', 'movement_type')
            && DB::table('stock_movements')->whereIn('movement_type', [
                'order_return',
                'order_cancellation',
                'pos_sale_return',
                'pos_sale_cancellation',
            ])->exists()
        ) {
            throw new RuntimeException('Impossible de supprimer les quantités retournées : des retours ou annulations de stock sont déjà enregistrés.');
        }

        if (Schema::hasColumn('pos_sale_items', 'returned_quantity')) {
            Schema::table('pos_sale_items', function (Blueprint $table): void {
                $table->dropColumn('returned_quantity');
            });
        }

        if (Schema::hasColumn('order_items', 'returned_quantity')) {
            Schema::table('order_items', function (Blueprint $table): void {
                $table->dropColumn('returned_quantity');
            });
        }
    }
};
