<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('supplier_receptions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('supplier_id')->nullable()->constrained('suppliers')->nullOnDelete();
            $table->foreignId('warehouse_id')->constrained('warehouses')->restrictOnDelete();
            $table->string('reference_number')->unique();
            $table->string('supplier_invoice_number')->nullable();
            $table->foreignId('received_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('received_at');
            $table->decimal('total_cost', 14, 2)->nullable();
            $table->string('status')->default('completed');
            $table->string('idempotency_key')->nullable()->unique();
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index(['warehouse_id', 'received_at']);
            $table->index(['supplier_id', 'received_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('supplier_receptions');
    }
};
