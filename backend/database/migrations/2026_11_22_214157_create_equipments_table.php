
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('equipments', function (Blueprint $table) {
            $table->id();

            // Utilisateur propriétaire du matériel
            $table->foreignId('user_id')
                ->constrained()
                ->cascadeOnDelete();

            // Informations générales
            $table->string('type'); // tractor, machine, implement...
            $table->string('name');
            $table->string('brand')->nullable();
            $table->string('model')->nullable();

            // Caractéristiques techniques
            $table->unsignedSmallInteger('year')->nullable();
            $table->string('engine')->nullable();
            $table->unsignedSmallInteger('horsepower')->nullable();
            $table->string('chassis_reference')->nullable();

            // Informations complémentaires
            $table->text('description')->nullable();

            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('equipments');
    }
};
