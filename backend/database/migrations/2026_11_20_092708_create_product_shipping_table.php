
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('product_shipping', function (Blueprint $table) {
            $table->id();

            $table->foreignId('product_id')
                ->unique()
                ->constrained()
                ->cascadeOnDelete();

            $table->string('sales_unit')->nullable();
            $table->unsignedInteger('minimum_quantity')->default(1);

            $table->string('packaging_type')->nullable();
            $table->text('packaging_description')->nullable();

            $table->unsignedInteger('preparation_time_days')->nullable();
            $table->text('delivery_information')->nullable();

            $table->boolean('is_active')->default(true);

            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('product_shipping');
    }
};
