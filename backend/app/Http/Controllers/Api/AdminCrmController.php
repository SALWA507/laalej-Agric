<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CrmActivity;
use App\Models\CrmOpportunity;
use App\Models\CrmTask;
use App\Models\Notification;
use App\Models\Supplier;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;

class AdminCrmController extends Controller
{
    public function overview(): JsonResponse
    {
        $today = Carbon::today()->toDateString();
        $activeStatuses = [CrmTask::STATUS_TODO, CrmTask::STATUS_IN_PROGRESS, CrmTask::STATUS_WAITING];
        $statusPlaceholders = implode(',', array_fill(0, count($activeStatuses), '?'));

        $taskAggregate = CrmTask::query()
            ->selectRaw(
                'COALESCE(SUM(CASE WHEN status IN ('.$statusPlaceholders.') THEN 1 ELSE 0 END), 0) as active_tasks, '.
                'COALESCE(SUM(CASE WHEN status IN ('.$statusPlaceholders.') AND priority = ? THEN 1 ELSE 0 END), 0) as urgent_tasks, '.
                'COALESCE(SUM(CASE WHEN status IN ('.$statusPlaceholders.') AND due_date IS NOT NULL AND DATE(due_date) < ? THEN 1 ELSE 0 END), 0) as overdue_tasks',
                array_merge(
                    $activeStatuses,
                    $activeStatuses,
                    [CrmTask::PRIORITY_URGENT],
                    $activeStatuses,
                    [$today]
                )
            )
            ->first();

        $openStages = [CrmOpportunity::STAGE_PROSPECT, CrmOpportunity::STAGE_QUOTE_SENT, CrmOpportunity::STAGE_NEGOTIATION];
        $allStages = [...$openStages, CrmOpportunity::STAGE_WON];
        $openPlaceholders = implode(',', array_fill(0, count($openStages), '?'));

        $stageExpressions = [];
        $stageBindings = [];
        foreach ($allStages as $stage) {
            $stageExpressions[] = 'COALESCE(SUM(CASE WHEN stage = ? THEN 1 ELSE 0 END), 0) as count_'.$stage;
            $stageExpressions[] = 'COALESCE(SUM(CASE WHEN stage = ? THEN estimated_amount ELSE 0 END), 0) as amount_'.$stage;
            $stageBindings[] = $stage;
            $stageBindings[] = $stage;
        }

        $stageExpressions[] = 'COALESCE(SUM(CASE WHEN stage IN ('.$openPlaceholders.') THEN estimated_amount ELSE 0 END), 0) as pipeline_total';
        $stageExpressions[] = 'COALESCE(SUM(CASE WHEN stage IN ('.$openPlaceholders.') AND follow_up_date IS NOT NULL AND DATE(follow_up_date) <= ? THEN 1 ELSE 0 END), 0) as follow_ups_due';

        $opportunityAggregate = CrmOpportunity::query()
            ->selectRaw(
                implode(', ', $stageExpressions),
                array_merge($stageBindings, $openStages, $openStages, [$today])
            )
            ->first();

        $stageCounts = [];
        $stageAmounts = [];
        foreach ($allStages as $stage) {
            $stageCounts[$stage] = (int) ($opportunityAggregate->{'count_'.$stage} ?? 0);
            $stageAmounts[$stage] = (float) ($opportunityAggregate->{'amount_'.$stage} ?? 0);
        }

        return response()->json([
            'data' => [
                'active_tasks' => (int) ($taskAggregate->active_tasks ?? 0),
                'urgent_tasks' => (int) ($taskAggregate->urgent_tasks ?? 0),
                'overdue_tasks' => (int) ($taskAggregate->overdue_tasks ?? 0),
                'opportunities_by_stage' => $stageCounts,
                'amounts_by_stage' => $stageAmounts,
                'pipeline_total' => (float) ($opportunityAggregate->pipeline_total ?? 0),
                'follow_ups_due' => (int) ($opportunityAggregate->follow_ups_due ?? 0),
            ],
        ]);
    }

    public function meta(): JsonResponse
    {
        $users = User::query()
            ->select(['id', 'name', 'first_name', 'last_name', 'role', 'email'])
            ->orderBy('name')
            ->get()
            ->map(fn (User $u) => [
                'id' => $u->id,
                'name' => $this->userLabel($u),
                'role' => $u->role,
                'email' => $u->email,
            ])->values();

        $customers = User::query()
            ->where('role', '!=', 'admin')
            ->select(['id', 'name', 'first_name', 'last_name', 'company_name', 'phone', 'email', 'city', 'role'])
            ->orderBy('company_name')
            ->orderBy('name')
            ->get()
            ->map(fn (User $u) => [
                'id' => $u->id,
                'name' => $this->userLabel($u),
                'company_name' => $u->company_name,
                'phone' => $u->phone,
                'email' => $u->email,
                'city' => $u->city,
            ])->values();

        $suppliers = Supplier::query()->where('is_active', true)->orderBy('name')->get(['id', 'name']);
        $warehouses = Warehouse::query()->where('is_active', true)->orderBy('name')->get(['id', 'name', 'code', 'city']);

        return response()->json([
            'data' => [
                'users' => $users,
                'customers' => $customers,
                'suppliers' => $suppliers,
                'warehouses' => $warehouses,
            ],
        ]);
    }

    public function tasks(Request $request): JsonResponse
    {
        $query = CrmTask::query()->with(['assignee:id,name,first_name,last_name,role', 'creator:id,name,first_name,last_name']);

        if ($request->filled('status')) {
            $query->where('status', $request->string('status'));
        }
        if ($request->filled('priority')) {
            $query->where('priority', $request->string('priority'));
        }
        if ($request->filled('search')) {
            $s = trim((string) $request->input('search'));
            $query->where(function ($q) use ($s) {
                $q->where('title', 'like', "%{$s}%")
                    ->orWhere('description', 'like', "%{$s}%")
                    ->orWhere('related_label', 'like', "%{$s}%");
            });
        }

        $tasks = $query->orderByRaw("FIELD(priority,'urgent','normal','low')")
            ->orderByRaw("FIELD(status,'in_progress','todo','waiting','done','cancelled')")
            ->orderBy('due_date')
            ->orderByDesc('created_at')
            ->get()
            ->map(fn (CrmTask $t) => $this->taskPayload($t));

        return response()->json(['data' => $tasks]);
    }

    public function storeTask(Request $request): JsonResponse
    {
        $data = $this->validateTask($request);
        $data['created_by'] = $request->user()->id;
        if (($data['status'] ?? null) === CrmTask::STATUS_DONE) {
            $data['completed_at'] = now();
        }
        $task = CrmTask::create($data);
        Notification::createForTask($task);
        $task->load(['assignee:id,name,first_name,last_name,role', 'creator:id,name,first_name,last_name']);

        return response()->json(['message' => 'Tâche créée.', 'data' => $this->taskPayload($task)], 201);
    }

    public function showTask(CrmTask $task): JsonResponse
    {
        $task->load(['assignee:id,name,first_name,last_name,role', 'creator:id,name,first_name,last_name']);

        return response()->json(['data' => $this->taskPayload($task)]);
    }

    public function updateTask(Request $request, CrmTask $task): JsonResponse
    {
        $data = $this->validateTask($request, true);
        if (array_key_exists('status', $data)) {
            $data['completed_at'] = $data['status'] === CrmTask::STATUS_DONE ? ($task->completed_at ?? now()) : null;
        }
        $task->update($data);
        $task->load(['assignee:id,name,first_name,last_name,role', 'creator:id,name,first_name,last_name']);

        return response()->json(['message' => 'Tâche mise à jour.', 'data' => $this->taskPayload($task)]);
    }

    public function destroyTask(CrmTask $task): JsonResponse
    {
        $task->delete();

        return response()->json(['message' => 'Tâche supprimée.']);
    }

    public function opportunities(Request $request): JsonResponse
    {
        $query = CrmOpportunity::query()->with([
            'customer:id,name,first_name,last_name,company_name,phone,email,city',
            'assignee:id,name,first_name,last_name,role',
            'activities' => fn ($q) => $q->latest('activity_date')->latest('id')->limit(5)->with('user:id,name,first_name,last_name'),
        ]);

        if ($request->filled('stage')) {
            $query->where('stage', $request->string('stage'));
        }
        if ($request->filled('search')) {
            $s = trim((string) $request->input('search'));
            $query->where(function ($q) use ($s) {
                $q->where('title', 'like', "%{$s}%")
                    ->orWhere('company_name', 'like', "%{$s}%")
                    ->orWhere('contact_name', 'like', "%{$s}%")
                    ->orWhere('city', 'like', "%{$s}%")
                    ->orWhere('products_interest', 'like', "%{$s}%");
            });
        }

        $items = $query->orderByDesc('updated_at')->get()->map(fn (CrmOpportunity $o) => $this->opportunityPayload($o));

        return response()->json(['data' => $items]);
    }

    public function storeOpportunity(Request $request): JsonResponse
    {
        $data = $this->validateOpportunity($request);
        $data['created_by'] = $request->user()->id;
        $this->hydrateCustomerFields($data);
        $opp = CrmOpportunity::create($data);
        $opp->load(['customer:id,name,first_name,last_name,company_name,phone,email,city', 'assignee:id,name,first_name,last_name,role', 'activities.user:id,name,first_name,last_name']);

        return response()->json(['message' => 'Opportunité créée.', 'data' => $this->opportunityPayload($opp)], 201);
    }

    public function showOpportunity(CrmOpportunity $opportunity): JsonResponse
    {
        $opportunity->load(['customer:id,name,first_name,last_name,company_name,phone,email,city', 'assignee:id,name,first_name,last_name,role', 'activities.user:id,name,first_name,last_name']);

        return response()->json(['data' => $this->opportunityPayload($opportunity)]);
    }

    public function updateOpportunity(Request $request, CrmOpportunity $opportunity): JsonResponse
    {
        $data = $this->validateOpportunity($request, true);
        $oldStage = $opportunity->stage;
        $this->hydrateCustomerFields($data, $opportunity);
        $opportunity->update($data);

        if (isset($data['stage']) && $data['stage'] !== $oldStage) {
            CrmActivity::create([
                'opportunity_id' => $opportunity->id,
                'customer_id' => $opportunity->customer_id,
                'user_id' => $request->user()->id,
                'type' => 'stage_change',
                'description' => 'Étape modifiée: '.$oldStage.' → '.$opportunity->stage,
                'activity_date' => now(),
            ]);
        }

        $opportunity->load(['customer:id,name,first_name,last_name,company_name,phone,email,city', 'assignee:id,name,first_name,last_name,role', 'activities.user:id,name,first_name,last_name']);

        return response()->json(['message' => 'Opportunité mise à jour.', 'data' => $this->opportunityPayload($opportunity)]);
    }

    public function destroyOpportunity(CrmOpportunity $opportunity): JsonResponse
    {
        $opportunity->delete();

        return response()->json(['message' => 'Opportunité supprimée.']);
    }

    public function storeActivity(Request $request, CrmOpportunity $opportunity): JsonResponse
    {
        $data = $request->validate([
            'type' => ['nullable', 'string', 'max:40'],
            'description' => ['required', 'string', 'max:2000'],
            'activity_date' => ['nullable', 'date'],
            'follow_up_date' => ['nullable', 'date'],
        ]);

        $activity = CrmActivity::create([
            'opportunity_id' => $opportunity->id,
            'customer_id' => $opportunity->customer_id,
            'user_id' => $request->user()->id,
            'type' => $data['type'] ?? 'note',
            'description' => $data['description'],
            'activity_date' => isset($data['activity_date']) ? Carbon::parse($data['activity_date']) : now(),
        ]);

        $updates = ['last_note' => $data['description']];
        if (array_key_exists('follow_up_date', $data)) {
            $updates['follow_up_date'] = $data['follow_up_date'] ?: null;
        }
        $opportunity->update($updates);

        $activity->load('user:id,name,first_name,last_name');

        return response()->json(['message' => 'Activité enregistrée.', 'data' => $activity], 201);
    }

    private function validateTask(Request $request, bool $partial = false): array
    {
        $required = $partial ? 'sometimes' : 'required';

        return $request->validate([
            'title' => [$required, 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            'priority' => [$required, Rule::in([CrmTask::PRIORITY_URGENT, CrmTask::PRIORITY_NORMAL, CrmTask::PRIORITY_LOW])],
            'status' => [$required, Rule::in([CrmTask::STATUS_TODO, CrmTask::STATUS_IN_PROGRESS, CrmTask::STATUS_WAITING, CrmTask::STATUS_DONE, CrmTask::STATUS_CANCELLED])],
            'type' => ['nullable', 'string', 'max:50'],
            'assigned_to' => ['nullable', 'integer', 'exists:users,id'],
            'due_date' => ['nullable', 'date'],
            'related_type' => ['nullable', 'string', 'max:40'],
            'related_id' => ['nullable', 'integer'],
            'related_label' => ['nullable', 'string', 'max:255'],
        ]);
    }

    private function validateOpportunity(Request $request, bool $partial = false): array
    {
        $required = $partial ? 'sometimes' : 'required';

        return $request->validate([
            'customer_id' => ['nullable', 'integer', 'exists:users,id'],
            'assigned_to' => ['nullable', 'integer', 'exists:users,id'],
            'title' => [$required, 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            'customer_type' => ['nullable', 'string', 'max:40'],
            'company_name' => ['nullable', 'string', 'max:255'],
            'contact_name' => ['nullable', 'string', 'max:255'],
            'city' => ['nullable', 'string', 'max:255'],
            'stage' => [$required, Rule::in([CrmOpportunity::STAGE_PROSPECT, CrmOpportunity::STAGE_QUOTE_SENT, CrmOpportunity::STAGE_NEGOTIATION, CrmOpportunity::STAGE_WON, CrmOpportunity::STAGE_LOST])],
            'estimated_amount' => ['nullable', 'numeric', 'min:0'],
            'products_interest' => ['nullable', 'string', 'max:255'],
            'follow_up_date' => ['nullable', 'date'],
            'last_note' => ['nullable', 'string'],
        ]);
    }

    private function hydrateCustomerFields(array &$data, ?CrmOpportunity $existing = null): void
    {
        $customerId = $data['customer_id'] ?? $existing?->customer_id;
        if ($customerId) {
            $customer = User::find($customerId);
            if ($customer) {
                $data['contact_name'] = $data['contact_name'] ?? $this->userLabel($customer);
                $data['company_name'] = $data['company_name'] ?? $customer->company_name;
                $data['city'] = $data['city'] ?? $customer->city;
            }
        }
    }

    private function taskPayload(CrmTask $task): array
    {
        return [
            'id' => $task->id,
            'title' => $task->title,
            'description' => $task->description,
            'priority' => $task->priority,
            'status' => $task->status,
            'type' => $task->type,
            'assigned_to' => $task->assigned_to,
            'assignee' => $task->assignee ? ['id' => $task->assignee->id, 'name' => $this->userLabel($task->assignee)] : null,
            'created_by' => $task->created_by,
            'creator' => $task->creator ? ['id' => $task->creator->id, 'name' => $this->userLabel($task->creator)] : null,
            'due_date' => $task->due_date?->toDateString(),
            'related_type' => $task->related_type,
            'related_id' => $task->related_id,
            'related_label' => $task->related_label,
            'completed_at' => $task->completed_at?->toIso8601String(),
            'created_at' => $task->created_at?->toIso8601String(),
        ];
    }

    private function opportunityPayload(CrmOpportunity $o): array
    {
        return [
            'id' => $o->id,
            'title' => $o->title,
            'description' => $o->description,
            'customer_type' => $o->customer_type,
            'company_name' => $o->company_name,
            'contact_name' => $o->contact_name,
            'city' => $o->city,
            'stage' => $o->stage,
            'estimated_amount' => (float) $o->estimated_amount,
            'products_interest' => $o->products_interest,
            'follow_up_date' => $o->follow_up_date?->toDateString(),
            'last_note' => $o->last_note,
            'created_at' => $o->created_at?->toIso8601String(),
            'customer' => $o->customer ? [
                'id' => $o->customer->id,
                'name' => $this->userLabel($o->customer),
                'company_name' => $o->customer->company_name,
                'phone' => $o->customer->phone,
                'email' => $o->customer->email,
                'city' => $o->customer->city,
            ] : null,
            'assignee' => $o->assignee ? ['id' => $o->assignee->id, 'name' => $this->userLabel($o->assignee)] : null,
            'activities' => $o->relationLoaded('activities') ? $o->activities->map(fn (CrmActivity $a) => [
                'id' => $a->id,
                'type' => $a->type,
                'description' => $a->description,
                'activity_date' => $a->activity_date?->toIso8601String(),
                'user' => $a->user ? ['id' => $a->user->id, 'name' => $this->userLabel($a->user)] : null,
            ])->values() : [],
        ];
    }

    private function userLabel(User $u): string
    {
        $full = trim(($u->first_name ?? '').' '.($u->last_name ?? ''));

        return $u->company_name ?: ($full !== '' ? $full : ($u->name ?: $u->email ?: 'Utilisateur #'.$u->id));
    }
}
