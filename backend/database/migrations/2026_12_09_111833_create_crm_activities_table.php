<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('crm_activities', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('opportunity_id')->nullable()->constrained('crm_opportunities')->cascadeOnDelete();
            $table->foreignId('customer_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('type', 40)->default('note'); // note, call, follow_up, stage_change, quote
            $table->text('description')->nullable();
            $table->timestamp('activity_date')->nullable();
            $table->timestamps();

            $table->index(['opportunity_id', 'activity_date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('crm_activities');
    }
};
