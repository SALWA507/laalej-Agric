<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AddressController extends Controller
{
    // Afficher les adresses du client connecté
    public function index(Request $request)
    {
        $addresses = $request->user()
            ->addresses()
            ->orderByDesc('is_default')
            ->latest()
            ->get();

        return response()->json([
            'success' => true,
            'data' => $addresses,
        ]);
    }

    // Ajouter une nouvelle adresse
    public function store(Request $request)
    {
        $validated = $request->validate([
            'title' => 'required|string|max:150',
            'recipient_name' => 'required|string|max:150',
            'phone' => 'required|string|max:30',
            'address_line' => 'required|string|max:255',
            'city' => 'required|string|max:100',
            'postal_code' => 'required|string|max:20',
            'country' => 'nullable|string|max:100',
            'is_default' => 'sometimes|boolean',
        ]);

        $user = $request->user();

        $makeDefault = $validated['is_default'] ?? ! $user->addresses()->exists();

        $address = DB::transaction(function () use ($user, $validated, $makeDefault) {
            if ($makeDefault) {
                $user->addresses()->update([
                    'is_default' => false,
                ]);
            }

            $validated['country'] = $validated['country'] ?? 'Maroc';
            $validated['is_default'] = $makeDefault;

            return $user->addresses()->create($validated);
        });

        return response()->json([
            'success' => true,
            'message' => 'Adresse ajoutée avec succès.',
            'data' => $address,
        ], 201);
    }

    // Modifier une adresse
    public function update(Request $request, $id)
    {
        $validated = $request->validate([
            'title' => 'sometimes|required|string|max:150',
            'recipient_name' => 'sometimes|required|string|max:150',
            'phone' => 'sometimes|required|string|max:30',
            'address_line' => 'sometimes|required|string|max:255',
            'city' => 'sometimes|required|string|max:100',
            'postal_code' => 'sometimes|required|string|max:20',
            'country' => 'sometimes|nullable|string|max:100',
            'is_default' => 'sometimes|boolean',
        ]);

        $user = $request->user();

        // Vérifier que l'adresse appartient au client connecté
        $address = $user->addresses()->findOrFail($id);

        DB::transaction(function () use ($user, $address, $validated) {
            if (($validated['is_default'] ?? false) === true) {
                $user->addresses()->update([
                    'is_default' => false,
                ]);
            }

            $address->update($validated);

            // Garder une adresse par défaut si l'ancienne a été désactivée
            if (
                array_key_exists('is_default', $validated) &&
                $validated['is_default'] === false &&
                $address->wasChanged('is_default')
            ) {
                $replacement = $user->addresses()
                    ->where('id', '!=', $address->id)
                    ->latest()
                    ->first();

                if ($replacement) {
                    $replacement->update(['is_default' => true]);
                } else {
                    $address->update(['is_default' => true]);
                }
            }
        });

        return response()->json([
            'success' => true,
            'message' => 'Adresse modifiée avec succès.',
            'data' => $address->fresh(),
        ]);
    }

    // Définir une adresse par défaut
    public function setDefault(Request $request, $id)
    {
        $user = $request->user();

        $address = $user->addresses()->findOrFail($id);

        DB::transaction(function () use ($user, $address) {
            $user->addresses()->update([
                'is_default' => false,
            ]);

            $address->update([
                'is_default' => true,
            ]);
        });

        return response()->json([
            'success' => true,
            'message' => 'Adresse définie par défaut.',
            'data' => $address->fresh(),
        ]);
    }

    // Supprimer une adresse
    public function destroy(Request $request, $id)
    {
        $user = $request->user();

        $address = $user->addresses()->findOrFail($id);
        $wasDefault = $address->is_default;

        DB::transaction(function () use ($user, $address, $wasDefault) {
            $address->delete();

            if ($wasDefault) {
                $replacement = $user->addresses()->latest()->first();

                if ($replacement) {
                    $replacement->update([
                        'is_default' => true,
                    ]);
                }
            }
        });

        return response()->json([
            'success' => true,
            'message' => 'Adresse supprimée avec succès.',
        ]);
    }
}
