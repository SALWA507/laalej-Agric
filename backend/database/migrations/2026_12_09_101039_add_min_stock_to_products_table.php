<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasColumn('products', 'min_stock')) {
            return;
        }

        Schema::table('products', function (Blueprint $table): void {
            $table->unsignedInteger('min_stock')
                ->default(10)
                ->after('stock');
        });
    }

    public function down(): void
    {
        if (! Schema::hasColumn('products', 'min_stock')) {
            return;
        }

        Schema::table('products', function (Blueprint $table): void {
            $table->dropColumn('min_stock');
        });
    }
};
