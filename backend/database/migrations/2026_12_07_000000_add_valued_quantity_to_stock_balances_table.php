<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('stock_balances', function (Blueprint $table): void {
            $table->unsignedInteger('valued_quantity')->default(0)->after('quantity');
        });

        DB::table('stock_balances')
            ->whereNotNull('average_cost')
            ->update(['valued_quantity' => DB::raw('quantity')]);
    }

    public function down(): void
    {
        Schema::table('stock_balances', function (Blueprint $table): void {
            $table->dropColumn('valued_quantity');
        });
    }
};
