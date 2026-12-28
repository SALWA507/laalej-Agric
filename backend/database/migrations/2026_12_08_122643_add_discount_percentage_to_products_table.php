<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasColumn('products', 'discount_percentage')) {
            return;
        }

        Schema::table('products', function (Blueprint $table): void {
            $table->decimal('discount_percentage', 5, 2)
                ->default(0)
                ->after('price');
        });
    }

    public function down(): void
    {
        if (! Schema::hasColumn('products', 'discount_percentage')) {
            return;
        }

        Schema::table('products', function (Blueprint $table): void {
            $table->dropColumn('discount_percentage');
        });
    }
};
