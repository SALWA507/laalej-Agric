<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            if (! Schema::hasColumn('users', 'customer_type')) {
                $table->string('customer_type', 40)->nullable()->after('role');
            }
            if (! Schema::hasColumn('users', 'region')) {
                $table->string('region')->nullable()->after('city');
            }
            if (! Schema::hasColumn('users', 'address')) {
                $table->string('address')->nullable()->after('region');
            }
            if (! Schema::hasColumn('users', 'credit_limit')) {
                $table->decimal('credit_limit', 12, 2)->nullable()->after('address');
            }
            if (! Schema::hasColumn('users', 'commercial_responsible_id')) {
                $table->foreignId('commercial_responsible_id')->nullable()->after('credit_limit')->constrained('users')->nullOnDelete();
            }
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            if (Schema::hasColumn('users', 'commercial_responsible_id')) {
                $table->dropConstrainedForeignId('commercial_responsible_id');
            }
            foreach (['credit_limit', 'address', 'region', 'customer_type'] as $col) {
                if (Schema::hasColumn('users', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};
