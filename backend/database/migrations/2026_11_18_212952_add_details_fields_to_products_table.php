<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->string('model_number')->nullable();
            $table->string('warranty')->nullable();
            $table->json('features')->nullable();
            $table->json('technical_specs')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->dropColumn([
                'model_number',
                'warranty',
                'features',
                'technical_specs',
            ]);
        });
    }
};
