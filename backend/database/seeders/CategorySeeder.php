<?php

namespace Database\Seeders;

use App\Models\Category;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

class CategorySeeder extends Seeder
{
    public function run(): void
    {
        $categories = [
            [
                'name' => 'Pièces agricoles',
                'slug' => 'pieces-agricoles',
                'description' => 'Pièces de rechange pour équipements agricoles.',
            ],
            [
                'name' => 'Machinisme agricole',
                'slug' => 'machinisme-agricole',
                'description' => 'Machines et équipements agricoles.',
            ],
            [
                'name' => 'Irrigation & pompage',
                'slug' => 'irrigation-pompage',
                'description' => 'Solutions d’irrigation et équipements de pompage.',
            ],
            [
                'name' => 'Pièces industrielles',
                'slug' => 'pieces-industrielles',
                'description' => 'Pièces et composants pour équipements industriels.',
            ],
            [
                'name' => 'Droguerie pro',
                'slug' => 'droguerie-pro',
                'description' => 'Produits et fournitures pour professionnels.',
            ],
            [
                'name' => 'Pièces auto',
                'slug' => 'pieces-auto',
                'description' => 'Pièces de rechange automobiles.',
            ],
        ];

        foreach ($categories as $category) {
            Category::updateOrCreate(
                ['slug' => $category['slug']],
                [
                    'name' => $category['name'],
                    'description' => $category['description'],
                    'is_active' => true,
                ]
            );
        }
    }
}
