<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('price_requests', function (Blueprint $table) {
            $table->string('quote_number')
                ->nullable()
                ->unique();

            $table->decimal('quoted_amount', 12, 2)
                ->nullable();

            $table->string('advisor_name')
                ->nullable();

            $table->date('valid_until')
                ->nullable();

            $table->timestamp('quoted_at')
                ->nullable();

            $table->text('quote_notes')
                ->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('price_requests', function (Blueprint $table) {
            $table->dropUnique(['quote_number']);

            $table->dropColumn([
                'quote_number',
                'quoted_amount',
                'advisor_name',
                'valid_until',
                'quoted_at',
                'quote_notes',
            ]);
        });
    }
};
