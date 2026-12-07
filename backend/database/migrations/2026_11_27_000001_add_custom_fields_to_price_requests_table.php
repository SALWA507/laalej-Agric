<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('price_requests', function (Blueprint $table) {
            $table->foreignId('product_id')->nullable()->change();
            $table->foreignId('product_variant_id')->nullable()->change();
            $table->unsignedInteger('quantity')->nullable()->change();
            $table->decimal('unit_price', 10, 2)->nullable()->change();
            $table->decimal('subtotal', 10, 2)->nullable()->change();

            $table->string('request_number')->nullable()->unique()->after('id');
            $table->string('customer_name')->nullable()->after('user_id');
            $table->string('company_name')->nullable()->after('customer_name');
            $table->string('phone', 50)->nullable()->after('company_name');
            $table->string('email')->nullable()->after('phone');
            $table->string('region')->nullable()->after('email');
            $table->string('city')->nullable()->after('region');
            $table->text('address')->nullable()->after('city');
            $table->string('component_name')->nullable()->after('notes');
            $table->string('machine_name')->nullable()->after('component_name');
            $table->text('description')->nullable()->after('machine_name');
            $table->string('attachment_path')->nullable()->after('description');
            $table->string('delivery_time')->nullable()->after('quote_notes');
            $table->string('payment_terms')->nullable()->after('delivery_time');
            $table->string('admin_comment')->nullable()->after('payment_terms');
            $table->timestamp('client_response_at')->nullable()->after('admin_comment');
            $table->text('client_response_notes')->nullable()->after('client_response_at');
        });

        DB::table('price_requests')
            ->whereNull('request_number')
            ->orderBy('id')
            ->get(['id'])
            ->each(function ($request) {
                DB::table('price_requests')
                    ->where('id', $request->id)
                    ->update([
                        'request_number' => 'DEV-'.str_pad((string) $request->id, 3, '0', STR_PAD_LEFT),
                    ]);
            });
    }

    public function down(): void
    {
        Schema::table('price_requests', function (Blueprint $table) {
            $table->dropColumn([
                'request_number',
                'customer_name',
                'company_name',
                'phone',
                'email',
                'region',
                'city',
                'address',
                'component_name',
                'machine_name',
                'description',
                'attachment_path',
                'delivery_time',
                'payment_terms',
                'admin_comment',
                'client_response_at',
                'client_response_notes',
            ]);

            $table->foreignId('product_id')->nullable(false)->change();
            $table->foreignId('product_variant_id')->nullable(false)->change();
            $table->unsignedInteger('quantity')->nullable(false)->change();
            $table->decimal('unit_price', 10, 2)->nullable(false)->change();
            $table->decimal('subtotal', 10, 2)->nullable(false)->change();
        });
    }
};
