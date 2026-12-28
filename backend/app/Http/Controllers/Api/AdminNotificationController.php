<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Notification;
use Illuminate\Http\JsonResponse;

class AdminNotificationController extends Controller
{
    public function index(): JsonResponse
    {
        $notifications = Notification::query()
            ->latestFirst()
            ->limit(50)
            ->get()
            ->map(fn (Notification $notification): array => $notification->toAdminPayload());

        return response()->json([
            'message' => 'Notifications récupérées.',
            'data' => $notifications,
            'unread_count' => Notification::query()->unread()->count(),
        ]);
    }

    public function markRead(Notification $notification): JsonResponse
    {
        $notification->update(['is_read' => true]);

        return response()->json([
            'message' => 'Notification marquée comme lue.',
            'data' => $notification->toAdminPayload(),
            'unread_count' => Notification::query()->unread()->count(),
        ]);
    }

    public function markAllRead(): JsonResponse
    {
        Notification::query()->unread()->update(['is_read' => true]);

        return response()->json([
            'message' => 'Toutes les notifications ont été marquées comme lues.',
            'unread_count' => 0,
        ]);
    }
}
