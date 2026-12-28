<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('crm_opportunities', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('customer_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('assigned_to')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('title');
            $table->text('description')->nullable();
            $table->string('customer_type', 40)->nullable(); // agriculteur, grand_compte, cooperative, societe, atelier, distributeur
            $table->string('company_name')->nullable();
            $table->string('contact_name')->nullable();
            $table->string('city')->nullable();
            $table->string('stage', 30)->default('prospect'); // prospect, quote_sent, negotiation, won, lost
            $table->decimal('estimated_amount', 12, 2)->default(0);
            $table->string('products_interest')->nullable();
            $table->date('follow_up_date')->nullable();
            $table->date('closed_at')->nullable();
            $table->text('last_note')->nullable();
            $table->timestamps();

            $table->index(['stage', 'follow_up_date']);
            $table->index(['assigned_to', 'stage']);
            $table->index('customer_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('crm_opportunities');
    }
};
