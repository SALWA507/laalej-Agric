<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasIndex('products', ['is_active', 'created_at'])) {
            Schema::table('products', function (Blueprint $table): void {
                $table->index(['is_active', 'created_at']);
            });
        }

        if (! Schema::hasIndex('products', ['is_active', 'discount_percentage'])) {
            Schema::table('products', function (Blueprint $table): void {
                $table->index(['is_active', 'discount_percentage']);
            });
        }

        if (! Schema::hasIndex('products', ['brand'])) {
            Schema::table('products', function (Blueprint $table): void {
                $table->index('brand');
            });
        }

        if (! Schema::hasIndex('products', ['subcategory'])) {
            Schema::table('products', function (Blueprint $table): void {
                $table->index('subcategory');
            });
        }

        if (! Schema::hasIndex('categories', ['is_active', 'created_at'])) {
            Schema::table('categories', function (Blueprint $table): void {
                $table->index(['is_active', 'created_at']);
            });
        }

        if (! Schema::hasIndex('orders', ['user_id', 'created_at'])) {
            Schema::table('orders', function (Blueprint $table): void {
                $table->index(['user_id', 'created_at']);
            });
        }

        if (! Schema::hasIndex('orders', ['status', 'created_at'])) {
            Schema::table('orders', function (Blueprint $table): void {
                $table->index(['status', 'created_at']);
            });
        }

        if (! Schema::hasIndex('orders', ['payment_status'])) {
            Schema::table('orders', function (Blueprint $table): void {
                $table->index('payment_status');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasIndex('products', ['is_active', 'created_at'])) {
            Schema::table('products', function (Blueprint $table): void {
                $table->dropIndex(['is_active', 'created_at']);
            });
        }

        if (Schema::hasIndex('products', ['is_active', 'discount_percentage'])) {
            Schema::table('products', function (Blueprint $table): void {
                $table->dropIndex(['is_active', 'discount_percentage']);
            });
        }

        if (Schema::hasIndex('products', ['brand'])) {
            Schema::table('products', function (Blueprint $table): void {
                $table->dropIndex(['brand']);
            });
        }

        if (Schema::hasIndex('products', ['subcategory'])) {
            Schema::table('products', function (Blueprint $table): void {
                $table->dropIndex(['subcategory']);
            });
        }

        if (Schema::hasIndex('categories', ['is_active', 'created_at'])) {
            Schema::table('categories', function (Blueprint $table): void {
                $table->dropIndex(['is_active', 'created_at']);
            });
        }

        if (Schema::hasIndex('orders', ['user_id', 'created_at'])) {
            Schema::table('orders', function (Blueprint $table): void {
                $table->dropIndex(['user_id', 'created_at']);
            });
        }

        if (Schema::hasIndex('orders', ['status', 'created_at'])) {
            Schema::table('orders', function (Blueprint $table): void {
                $table->dropIndex(['status', 'created_at']);
            });
        }

        if (Schema::hasIndex('orders', ['payment_status'])) {
            Schema::table('orders', function (Blueprint $table): void {
                $table->dropIndex(['payment_status']);
            });
        }
    }
};
