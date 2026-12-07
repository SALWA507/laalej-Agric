<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\StoreReview;
use Illuminate\Http\Request;

class AdminReviewController extends Controller
{
    // Afficher tous les avis du magasin
    public function index(Request $request)
    {
        $query = StoreReview::with('user');

        if ($request->filled('status')) {
            if ($request->status === 'approved') {
                $query->where('is_approved', true);
            } elseif ($request->status === 'pending') {
                $query->where('is_approved', false);
            }
        }

        $reviews = $query->latest()->paginate(15);

        return response()->json($reviews);
    }

    // Approuver un avis
    public function approve(StoreReview $review)
    {
        $review->update([
            'is_approved' => true,
        ]);

        return response()->json([
            'message' => 'Avis approuvé avec succès.',
            'review' => $review->fresh()->load('user'),
        ]);
    }

    // Refuser un avis
    public function reject(StoreReview $review)
    {
        $review->update([
            'is_approved' => false,
        ]);

        return response()->json([
            'message' => 'Avis refusé avec succès.',
            'review' => $review->fresh()->load('user'),
        ]);
    }

    // Supprimer un avis
    public function destroy(StoreReview $review)
    {
        $review->delete();

        return response()->json([
            'message' => 'Avis supprimé avec succès.',
        ]);
    }
}
