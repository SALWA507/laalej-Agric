<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Setting;
use App\Models\Warehouse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class AdminSettingController extends Controller
{
    public function show()
    {
        $setting = $this->loadSetting();
        $this->syncDefaultWarehouseFromSetting($setting);

        return response()->json([
            'data' => $this->payload($setting->fresh('defaultWarehouse')),
        ]);
    }

    public function update(Request $request)
    {
        $validated = $request->validate([
            'company_name' => ['nullable', 'string', 'max:255'],
            'rc_number' => ['nullable', 'string', 'max:100'],
            'ice_number' => ['nullable', 'string', 'max:100'],
            'support_phone' => ['nullable', 'string', 'max:30', 'regex:/^(\+212|0)(5|6|7|8)\d{8}$/'],
            'free_shipping_threshold' => ['nullable', 'numeric', 'min:0', 'max:99999999.99'],
            'default_warehouse_id' => [
                'nullable',
                'integer',
                Rule::exists('warehouses', 'id')->where(fn ($q) => $q->where('is_active', true)),
            ],
        ], [
            'support_phone.regex' => 'Le numéro de téléphone doit être un numéro marocain valide (ex: 0612345678 ou +212612345678).',
            'free_shipping_threshold.min' => 'Le seuil de livraison gratuite ne peut pas être négatif.',
            'default_warehouse_id.exists' => 'Le dépôt sélectionné est invalide ou inactif.',
        ]);

        $setting = $this->loadSetting();

        $payload = [
            'company_name' => $this->nullableString($validated['company_name'] ?? null),
            'rc_number' => $this->nullableString($validated['rc_number'] ?? null),
            'ice_number' => $this->nullableString($validated['ice_number'] ?? null),
            'support_phone' => $this->normalizePhone($validated['support_phone'] ?? null),
            'free_shipping_threshold' => array_key_exists('free_shipping_threshold', $validated) && $validated['free_shipping_threshold'] !== null
                ? round((float) $validated['free_shipping_threshold'], 2)
                : null,
            'default_warehouse_id' => isset($validated['default_warehouse_id']) ? (int) $validated['default_warehouse_id'] : null,
        ];

        DB::transaction(function () use ($setting, $payload) {
            $setting->fill($payload)->save();

            if ($payload['default_warehouse_id']) {
                Warehouse::query()->where('id', '!=', $payload['default_warehouse_id'])->update(['is_default' => false]);
                Warehouse::query()->where('id', $payload['default_warehouse_id'])->where('is_active', true)->update(['is_default' => true]);
            }
        });

        $fresh = $this->loadSetting();
        $this->syncDefaultWarehouseFromSetting($fresh);

        return response()->json([
            'message' => 'Paramètres enregistrés avec succès.',
            'data' => $this->payload($fresh->fresh('defaultWarehouse')),
        ]);
    }

    private function loadSetting(): Setting
    {
        $setting = Setting::query()->first();
        if ($setting) {
            return $setting;
        }

        $defaultWarehouse = Warehouse::query()->where('is_active', true)->where('is_default', true)->first()
            ?? Warehouse::query()->where('is_active', true)->orderBy('id')->first();

        return Setting::query()->create([
            'default_warehouse_id' => $defaultWarehouse?->id,
        ]);
    }

    private function syncDefaultWarehouseFromSetting(Setting $setting): void
    {
        $default = null;

        if ($setting->default_warehouse_id) {
            $default = Warehouse::query()
                ->where('id', $setting->default_warehouse_id)
                ->where('is_active', true)
                ->first();
        }

        if (! $default) {
            $default = Warehouse::query()->where('is_active', true)->where('is_default', true)->first()
                ?? Warehouse::query()->where('is_active', true)->orderBy('id')->first();

            if ($default && (int) $setting->default_warehouse_id !== (int) $default->id) {
                $setting->forceFill(['default_warehouse_id' => $default->id])->save();
            }
        }

        if ($default) {
            Warehouse::query()->where('is_default', true)->where('id', '!=', $default->id)->update(['is_default' => false]);
            if (! $default->is_default) {
                $default->forceFill(['is_default' => true])->save();
            }
        }
    }

    private function payload(Setting $setting): array
    {
        $warehouses = Warehouse::query()
            ->where('is_active', true)
            ->orderByDesc('is_default')
            ->orderBy('name')
            ->get(['id', 'name', 'code', 'city', 'is_default', 'is_active'])
            ->map(fn (Warehouse $warehouse) => [
                'id' => $warehouse->id,
                'name' => $warehouse->name,
                'code' => $warehouse->code,
                'city' => $warehouse->city,
                'is_default' => (bool) $warehouse->is_default,
                'is_active' => (bool) $warehouse->is_active,
            ])
            ->values();

        return [
            'company_name' => $setting->company_name,
            'rc_number' => $setting->rc_number,
            'ice_number' => $setting->ice_number,
            'support_phone' => $setting->support_phone,
            'free_shipping_threshold' => $setting->free_shipping_threshold !== null ? (float) $setting->free_shipping_threshold : null,
            'default_warehouse_id' => $setting->default_warehouse_id ? (int) $setting->default_warehouse_id : null,
            'default_warehouse' => $setting->defaultWarehouse ? [
                'id' => $setting->defaultWarehouse->id,
                'name' => $setting->defaultWarehouse->name,
                'code' => $setting->defaultWarehouse->code,
            ] : null,
            'warehouses' => $warehouses,
        ];
    }

    private function nullableString($value): ?string
    {
        $value = is_string($value) ? trim($value) : $value;

        return $value === '' ? null : $value;
    }

    private function normalizePhone($value): ?string
    {
        $phone = $this->nullableString($value);
        if (! $phone) {
            return null;
        }

        $phone = preg_replace('/[\s\-\.\(\)]/', '', $phone);
        if (str_starts_with($phone, '+212')) {
            $phone = '0'.substr($phone, 4);
        }

        return $phone;
    }
}
