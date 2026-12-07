<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ProfileController extends Controller
{
    /**
     * Mettre à jour le profil et les informations de facturation.
     */
    public function update(Request $request)
    {
        // Récupérer le client connecté
        $user = $request->user();

        // Validation des données
        $validated = $request->validate([
            'first_name' => ['required', 'string', 'max:100'],
            'last_name' => ['required', 'string', 'max:100'],

            'phone' => ['nullable', 'string', 'max:30'],

            'email' => [
                'required',
                'email',
                'max:255',
                Rule::unique('users', 'email')->ignore($user->id),
            ],

            'company_name' => ['nullable', 'string', 'max:255'],
            'tax_id' => ['nullable', 'string', 'max:100'],
            'city' => ['nullable', 'string', 'max:100'],
        ]);

        // Mise à jour des informations du client
        $user->first_name = $validated['first_name'];
        $user->last_name = $validated['last_name'];
        $user->phone = $validated['phone'] ?? null;
        $user->email = $validated['email'];
        $user->company_name = $validated['company_name'] ?? null;
        $user->tax_id = $validated['tax_id'] ?? null;
        $user->city = $validated['city'] ?? null;

        $user->save();

        // Retourner les informations actualisées
        return response()->json([
            'success' => true,
            'message' => 'Votre profil a été mis à jour avec succès.',
            'data' => $user->fresh(),
        ], 200);
    }
}
