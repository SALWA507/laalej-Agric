<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\StoreReview;
use Illuminate\Http\Request;

class StoreReviewController extends Controller
{
    // Récupérer les avis approuvés du magasin
    public function index(Request $request)
    {
        $query = StoreReview::query()
            ->where('is_approved', true);

        // Filtrer par note
        if ($request->filled('rating')) {
            $query->where('rating', $request->input('rating'));
        }

        // Trier les avis
        if ($request->input('sort') === 'oldest') {
            $query->oldest();
        } elseif ($request->input('sort') === 'highest') {
            $query->orderByDesc('rating');
        } elseif ($request->input('sort') === 'lowest') {
            $query->orderBy('rating');
        } else {
            $query->latest();
        }

        $reviews = $query->paginate(10);

        // Statistiques des avis approuvés
        $approvedReviews = StoreReview::where('is_approved', true);

        $summary = [
            'total_reviews' => (clone $approvedReviews)->count(),
            'average_rating' => round(
                (clone $approvedReviews)->avg('rating') ?? 0,
                1
            ),
            'average_service' => round(
                (clone $approvedReviews)->avg('service_rating') ?? 0,
                1
            ),
            'average_delivery' => round(
                (clone $approvedReviews)->avg('delivery_rating') ?? 0,
                1
            ),
            'average_quality' => round(
                (clone $approvedReviews)->avg('quality_rating') ?? 0,
                1
            ),
        ];

        return response()->json([
            'summary' => $summary,
            'reviews' => $reviews,
        ]);
    }

    // Ajouter un avis sur le magasin
    public function store(Request $request)
    {
        $validated = $request->validate([
            'customer_name' => ['required', 'string', 'max:255'],
            'customer_email' => ['nullable', 'email', 'max:255'],

            'rating' => ['required', 'integer', 'between:1,5'],
            'service_rating' => ['nullable', 'integer', 'between:1,5'],
            'delivery_rating' => ['nullable', 'integer', 'between:1,5'],
            'quality_rating' => ['nullable', 'integer', 'between:1,5'],

            'title' => ['nullable', 'string', 'max:255'],
            'comment' => ['nullable', 'string'],
        ]);

        $review = StoreReview::create([
            ...$validated,
            'user_id' => $request->user()?->id,
            'is_verified_purchase' => false,
            'is_approved' => false,
        ]);

        return response()->json([
            'message' => 'Votre avis a été envoyé et sera publié après validation.',
            'review' => $review,
        ], 201);
    }
}
