
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('store_reviews', function (Blueprint $table) {
            $table->id();

            $table->foreignId('user_id')
                ->nullable()
                ->constrained()
                ->nullOnDelete();

            // Customer information saved with the review
            $table->string('customer_name');
            $table->string('customer_email')->nullable();

            // Overall store rating
            $table->unsignedTinyInteger('rating');

            // Separate ratings for store services
            $table->unsignedTinyInteger('service_rating')->nullable();
            $table->unsignedTinyInteger('delivery_rating')->nullable();
            $table->unsignedTinyInteger('quality_rating')->nullable();

            $table->string('title')->nullable();
            $table->text('comment')->nullable();

            $table->boolean('is_verified_purchase')->default(false);
            $table->boolean('is_approved')->default(false);

            $table->timestamps();

            $table->index('is_approved');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('store_reviews');
    }
};
