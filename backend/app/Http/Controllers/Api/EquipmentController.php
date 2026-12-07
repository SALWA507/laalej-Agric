<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Equipment;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class EquipmentController extends Controller
{
    // Afficher les équipements du client connecté
    public function index(Request $request)
    {
        $equipments = $request->user()
            ->equipments()
            ->latest()
            ->get();

        return response()->json([
            'message' => 'Liste des équipements récupérée avec succès.',
            'data' => $equipments,
        ]);
    }

    // Ajouter un équipement
    public function store(Request $request)
    {
        $validated = $request->validate([
            'type' => ['required', 'string', Rule::in([
                'tractor',
                'machine',
                'implement',
            ])],
            'name' => ['required', 'string', 'max:255'],
            'brand' => ['nullable', 'string', 'max:255'],
            'model' => ['nullable', 'string', 'max:255'],
            'year' => ['nullable', 'integer', 'min:1900', 'max:'.(date('Y') + 1)],
            'engine' => ['nullable', 'string', 'max:255'],
            'horsepower' => ['nullable', 'integer', 'min:1', 'max:10000'],
            'chassis_reference' => ['nullable', 'string', 'max:255'],
            'description' => ['nullable', 'string'],
        ]);

        $equipment = $request->user()
            ->equipments()
            ->create($validated);

        return response()->json([
            'message' => 'Équipement ajouté avec succès.',
            'data' => $equipment,
        ], 201);
    }

    // Afficher un équipement
    public function show(Request $request, Equipment $equipment)
    {
        abort_unless($equipment->user_id === $request->user()->id, 403);

        return response()->json([
            'data' => $equipment,
        ]);
    }

    // Modifier un équipement
    public function update(Request $request, Equipment $equipment)
    {
        abort_unless($equipment->user_id === $request->user()->id, 403);

        $validated = $request->validate([
            'type' => ['sometimes', 'required', 'string', Rule::in([
                'tractor',
                'machine',
                'implement',
            ])],
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'brand' => ['sometimes', 'nullable', 'string', 'max:255'],
            'model' => ['sometimes', 'nullable', 'string', 'max:255'],
            'year' => ['sometimes', 'nullable', 'integer', 'min:1900', 'max:'.(date('Y') + 1)],
            'engine' => ['sometimes', 'nullable', 'string', 'max:255'],
            'horsepower' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:10000'],
            'chassis_reference' => ['sometimes', 'nullable', 'string', 'max:255'],
            'description' => ['sometimes', 'nullable', 'string'],
        ]);

        $equipment->update($validated);

        return response()->json([
            'message' => 'Équipement modifié avec succès.',
            'data' => $equipment->fresh(),
        ]);
    }

    // Supprimer un équipement
    public function destroy(Request $request, Equipment $equipment)
    {
        abort_unless($equipment->user_id === $request->user()->id, 403);

        $equipment->delete();

        return response()->json([
            'message' => 'Équipement supprimé avec succès.',
        ]);
    }
}
