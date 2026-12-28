<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Setting;

class PublicSettingController extends Controller
{
    public function show()
    {
        $setting = Setting::query()->first();

        return response()->json([
            'data' => [
                'company_name' => $setting?->company_name,
                'support_phone' => $setting?->support_phone,
                'free_shipping_threshold' => $setting?->free_shipping_threshold !== null ? (float) $setting->free_shipping_threshold : null,
            ],
        ]);
    }
}
