<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('supplier_reception_items', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('supplier_reception_id')->constrained('supplier_receptions')->cascadeOnDelete();
            $table->foreignId('product_id')->constrained('products')->restrictOnDelete();
            $table->foreignId('location_id')->nullable()->constrained('locations')->nullOnDelete();
            $table->unsignedInteger('quantity');
            $table->decimal('unit_cost', 12, 4)->nullable();
            $table->decimal('line_total', 14, 2)->nullable();
            $table->timestamps();

            $table->index(['supplier_reception_id', 'product_id']);
            $table->index(['product_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('supplier_reception_items');
    }
};
