import { useState, type ComponentProps } from "react";

import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type {
  EquipmentScanDraft,
  LoadoutPreviewRow,
  SavedGym,
  SubstituteCandidate,
  SubstitutionReason,
} from "@/domain/models/loadout";
import {
  describeLoadoutRow,
  type EquipmentPickerGroup,
} from "@/domain/services/loadout.service";
import { EquipmentAwareSwapSheet } from "@/ui/components/workouts/EquipmentAwareSwapSheet";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { EquipmentScanSheetPresenter } from "@/ui/presenters/loadout/EquipmentScanSheetPresenter";
import {
  GymDeleteSheet,
  GymFormStep,
  GymScanStep,
  GymStartStep,
} from "@/ui/presenters/loadout/GymEditorPresenter";
import { GymsLockedPanel } from "@/ui/presenters/loadout/GymsLockedPanel";
import { LoadoutAdaptingStep } from "@/ui/presenters/loadout/LoadoutAdaptingStep";
import { LoadoutCollectStep } from "@/ui/presenters/loadout/LoadoutCollectStep";
import { LoadoutManualStep } from "@/ui/presenters/loadout/LoadoutManualStep";
import {
  LoadoutReviewStep,
  type LoadoutRowView,
} from "@/ui/presenters/loadout/LoadoutReviewStep";
import { LoadoutSavedStep } from "@/ui/presenters/loadout/LoadoutSavedStep";
import { LoadoutUpsellSheet } from "@/ui/presenters/loadout/LoadoutUpsellSheet";
import { SavedGymsPresenter } from "@/ui/presenters/loadout/SavedGymsPresenter";
import type { Scene } from ".";

const noop = () => undefined;
const PIXEL =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

const KIT: EquipmentPickerGroup[] = [
  {
    category: "free_weights",
    label: "Free weights",
    items: ["Barbell", "Dumbbells", "Kettlebell"].map((name) => ({
      id: name,
      name,
    })),
  },
  {
    category: "machines",
    label: "Machines",
    items: ["Leg press", "Smith machine"].map((name) => ({ id: name, name })),
  },
] as unknown as EquipmentPickerGroup[];
const PICKED = new Set(["Barbell", "Leg press"]);
const names = new Map(
  KIT.flatMap((g) => g.items.map((e) => [e.id, e.name] as const)),
);

const gym = (id: string, name: string): SavedGym => ({
  id,
  name,
  equipmentTypeIds: ["Barbell", "Dumbbells"],
  createdAt: null,
  updatedAt: null,
});
const GYMS = [gym("g1", "Hotel gym"), gym("g2", "Home garage")];

const DRAFT: EquipmentScanDraft = {
  detected: [
    {
      equipmentTypeId: "Body",
      name: "Bodyweight",
      confidence: 1,
      source: "injected",
    },
    {
      equipmentTypeId: "Barbell",
      name: "Barbell",
      confidence: 0.9,
      source: "model",
    },
    {
      equipmentTypeId: "Kettlebell",
      name: "Kettlebell",
      confidence: 0.6,
      source: "model",
    },
  ],
  unmatched: [{ label: "Sled", confidence: 0.4 }],
  notes: "A small room with a rack.",
  modelId: "m",
};

const scan = (
  over: Partial<ComponentProps<typeof EquipmentScanSheetPresenter>>,
) => (
  <EquipmentScanSheetPresenter
    visible
    onClose={noop}
    stage="capture"
    draft={null}
    deselectedIds={new Set(["Kettlebell"])}
    errorKind={null}
    hasCameraPermission
    offline={false}
    onRequestPermission={noop}
    onTakePhoto={noop}
    onPickFromLibrary={noop}
    onToggleDetection={noop}
    onUseDraft={noop}
    onRetry={noop}
    onPickManually={noop}
    onUpgrade={noop}
    {...over}
  />
);

const reason = (over: Partial<SubstitutionReason>): SubstitutionReason => ({
  code: "kept_compatible",
  missingEquipment: [],
  matchedOn: [],
  flags: [],
  note: null,
  selectedBy: null,
  ...over,
});
const planned = (
  sortOrder: number,
  name: string | null,
  over: Partial<LoadoutPreviewRow>,
): LoadoutPreviewRow => ({
  sortOrder,
  status: "kept",
  exerciseId: name,
  substitutedFromExerciseId: null,
  reason: reason({}),
  exercise: name
    ? {
        id: name,
        name,
        category: "strength",
        difficultyLevel: "intermediate",
        thumbnailUrl: null,
        equipmentRequired: [],
      }
    : null,
  supersetGroup: null,
  targetSets: 3,
  targetRepsMin: 8,
  targetRepsMax: 10,
  targetDurationSeconds: null,
  restSeconds: 90,
  notes: null,
  ...over,
});
const swapped = reason({
  code: "equipment_unavailable",
  missingEquipment: ["Leg press"],
  matchedOn: ["primary_muscles"],
  note: "Works the same muscles from a similar angle.",
  selectedBy: "model",
});
const view = (
  row: LoadoutPreviewRow,
  tag: string,
  over: Partial<LoadoutRowView> = {},
): LoadoutRowView => ({
  row,
  copy: describeLoadoutRow(row, names),
  tag,
  isSupersetMember: row.supersetGroup != null,
  displayName: row.exercise?.name ?? "Leg press",
  displayExerciseId: row.exerciseId,
  isManualPick: false,
  isDropped: false,
  isAccepted: false,
  needsAttention: false,
  ...over,
});
const ROWS: LoadoutRowView[] = [
  view(planned(0, "Back Squat", {}), "1"),
  view(
    planned(1, "Goblet Squat", {
      status: "swapped",
      substitutedFromExerciseId: "x",
      reason: swapped,
      supersetGroup: 1,
    }),
    "A1",
  ),
  view(planned(2, "Pull-up", { supersetGroup: 1 }), "A2"),
  view(
    planned(3, null, {
      status: "unresolved",
      reason: reason({ code: "no_candidate", missingEquipment: ["Leg press"] }),
    }),
    "3",
    { needsAttention: true },
  ),
  view(
    planned(4, "Band Row", {
      status: "swapped",
      substitutedFromExerciseId: "y",
      reason: { ...swapped, flags: ["intensity_mismatch"] },
    }),
    "4",
    { needsAttention: true },
  ),
  view(planned(5, "Calf Raise", {}), "5", { isDropped: true }),
];

const review = (over: Partial<ComponentProps<typeof LoadoutReviewStep>>) => (
  <LoadoutReviewStep
    workoutName="Lower Body B"
    gymLabel="Hotel gym"
    preview={{
      workoutId: "w",
      parentName: "Lower Body B",
      savedGymId: "g1",
      equipmentTypeIds: ["Barbell"],
      rows: ROWS.map((r) => r.row),
      meta: {
        keptCount: 3,
        swappedCount: 2,
        unresolvedCount: 1,
        intensityMismatchCount: 1,
        candidateCount: 200,
        candidatePoolTruncated: true,
        modelId: "m",
      },
    }}
    rows={ROWS}
    attentionCount={2}
    isSaving={false}
    saveError={null}
    onBack={noop}
    onExercisePress={noop}
    onSwapRow={noop}
    onAcceptMismatch={noop}
    onDropRow={noop}
    onRestoreRow={noop}
    onSave={noop}
    onSaveAndStart={noop}
    {...over}
  />
);

const adapting = (
  error: ComponentProps<typeof LoadoutAdaptingStep>["error"],
) => (
  <LoadoutAdaptingStep
    workoutName="Lower Body B"
    gymLabel="Hotel gym"
    error={error}
    onBack={noop}
    onRetry={noop}
    onPickManually={noop}
    onUpgrade={noop}
  />
);

const manual = (over: Partial<ComponentProps<typeof LoadoutManualStep>>) => (
  <LoadoutManualStep
    groups={KIT}
    selectedIds={PICKED}
    onToggle={noop}
    name=""
    onNameChange={noop}
    saveAsGym
    onToggleSave={noop}
    isLoading={false}
    onBack={noop}
    onAdapt={noop}
    {...over}
  />
);

const form = (over: Partial<ComponentProps<typeof GymFormStep>>) => (
  <GymFormStep
    mode="edit"
    name="Hotel gym"
    nameError={null}
    selectedIds={PICKED}
    formError={null}
    groups={KIT}
    equipmentLoading={false}
    saving={false}
    scanAvailable
    onName={noop}
    onToggle={noop}
    onRetryEquipment={noop}
    onScan={noop}
    onDelete={noop}
    onSave={noop}
    {...over}
  />
);

const saved = (over: Partial<ComponentProps<typeof SavedGymsPresenter>>) => (
  <SavedGymsPresenter
    gyms={GYMS}
    isLoading={false}
    loadError={null}
    equipmentNameById={names}
    onNewGym={noop}
    onOpenGym={noop}
    {...over}
  />
);

const candidate = (id: string, name: string): SubstituteCandidate => ({
  id,
  name,
  category: "strength",
  difficultyLevel: "intermediate",
  thumbnailUrl: null,
  equipmentRequired: id === "bad" ? ["Barbell"] : [],
  matchedOn: ["primary_muscles", "difficulty"],
});

export function SwapSheet({ message }: { message?: string }) {
  const [adapters] = useState(() => {
    const api = new InMemoryApiAdapter();
    api.substitutes = {
      best: [candidate("ok", "Dumbbell Press"), candidate("in", "Push-up")],
      others: [candidate("bad", "Barbell Bench Press")],
      meta: { truncated: true },
    };
    return {
      api,
      auth: new InMemoryAuthAdapter(),
      storage: new InMemoryStorageAdapter(),
      netInfo: new InMemoryNetInfoAdapter(true),
    } as never;
  });
  return (
    <AdapterProvider adapters={adapters}>
      <EquipmentAwareSwapSheet
        visible
        onClose={noop}
        forExerciseId="ex-source"
        exerciseName="Machine Chest Press"
        equipmentTypeIds={["Dumbbells"]}
        equipmentContextLabel="Hotel gym"
        equipmentNameById={names}
        existingExerciseIds={["in"]}
        onSelect={noop}
        onCreateExercise={noop}
        unavailableMessage={message}
      />
    </AdapterProvider>
  );
}

export const gymScenes: Record<string, Scene> = {
  "gyms-start": {
    render: () => <GymStartStep scanAvailable onScan={noop} onPick={noop} />,
  },
  "gyms-scan": {
    render: () => (
      <GymScanStep
        photoUri={PIXEL}
        draft={DRAFT}
        removedIds={new Set(["Kettlebell"])}
        onToggle={noop}
        onContinue={noop}
      />
    ),
  },
  "gyms-form": { render: () => form({}) },
  "gyms-form-errors": {
    render: () =>
      form({
        mode: "new",
        name: "",
        nameError: "Give your gym a name.",
        formError: "Could not save. Try again.",
        selectedIds: new Set(),
      }),
  },
  "gyms-form-empty": { render: () => form({ groups: [] }) },
  "gyms-delete": {
    render: () => (
      <GymDeleteSheet
        visible
        gymName="Hotel gym"
        deleting={false}
        error="Could not delete. Try again."
        onDelete={noop}
        onClose={noop}
      />
    ),
  },
  "gyms-list": { render: () => saved({}) },
  "gyms-list-error": {
    render: () => saved({ gyms: [], loadError: "Could not load your gyms." }),
  },
  "gyms-list-empty": { render: () => saved({ gyms: [] }) },
  "gyms-locked": { render: () => <GymsLockedPanel onUpgrade={noop} /> },
  "adapt-collect": {
    render: () => (
      <LoadoutCollectStep
        workoutName="Lower Body B"
        scanAvailable
        savedGyms={GYMS}
        isLoadingGyms={false}
        onBack={noop}
        onScan={noop}
        onManual={noop}
        onUseGym={noop}
      />
    ),
  },
  "adapt-collect-loading": {
    render: () => (
      <LoadoutCollectStep
        workoutName="Lower Body B"
        scanAvailable={false}
        savedGyms={[]}
        isLoadingGyms
        onBack={noop}
        onScan={noop}
        onManual={noop}
        onUseGym={noop}
      />
    ),
  },
  "adapt-manual": { render: () => manual({}) },
  "adapt-manual-none": {
    render: () => manual({ selectedIds: new Set(), saveAsGym: false }),
  },
  "adapt-working": { render: () => adapting(null) },
  "adapt-limit": { render: () => adapting("limit") },
  "adapt-failed": { render: () => adapting("generic") },
  "adapt-review": { render: () => review({}) },
  "adapt-review-top": {
    render: () =>
      review({ rows: ROWS.slice(3), saveError: "Could not save. Try again." }),
  },
  "adapt-review-saving": {
    render: () => review({ rows: ROWS.slice(0, 1), isSaving: true }),
  },
  "adapt-saved": {
    render: () => (
      <LoadoutSavedStep
        workoutName="Lower Body B"
        gymLabel="Hotel gym"
        onDone={noop}
      />
    ),
  },
  "adapt-upsell": {
    render: () => (
      <LoadoutUpsellSheet
        visible
        onClose={noop}
        priceMonthly={29.99}
        onUpgrade={noop}
      />
    ),
  },
  "scan-capture": { render: () => scan({}) },
  "scan-offline": {
    render: () => scan({ offline: true }),
  },
  "scan-reading": { render: () => scan({ stage: "scanning" }) },
  "scan-draft": { render: () => scan({ stage: "draft", draft: DRAFT }) },
  "scan-limit": { render: () => scan({ stage: "error", errorKind: "limit" }) },
  "scan-failed": {
    render: () => scan({ stage: "error", errorKind: "unavailable" }),
  },
  "swap-sheet": { render: () => <SwapSheet /> },
  "swap-unavailable": {
    render: () => <SwapSheet message="Not available right now." />,
  },
};
