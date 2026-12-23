import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useForm, useWatch } from "react-hook-form";
import type { EquipmentScanDraft, SavedGym } from "@/domain/models/loadout";
import { scanDraftToEquipmentIds } from "@/domain/services/loadout.service";
import { messageAt } from "@/shared/form";
import { ErrorState } from "@/ui/components";
import { ScreenShell } from "@/ui/components/ScreenShell";
import {
  gymNameError,
  gymResolver,
  type GymFormValues,
} from "@/ui/forms/gymForms";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useEquipmentCatalogue } from "@/ui/hooks/useEquipmentCatalogue";
import { useEquipmentScan } from "@/ui/hooks/useEquipmentScan";
import { useLoadoutGate } from "@/ui/hooks/useLoadoutGate";
import { useNoBackSwipeWhile } from "@/ui/hooks/useNoBackSwipeWhile";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useSavedGyms } from "@/ui/hooks/useSavedGyms";
import { useLeaveAfterSave } from "@/ui/hooks/useLeaveAfterSave";
import { EquipmentScanSheetPresenter } from "@/ui/presenters/loadout/EquipmentScanSheetPresenter";
import {
  GymDeleteSheet,
  GymFormStep,
  GymScanStep,
  GymStartStep,
} from "@/ui/presenters/loadout/GymEditorPresenter";
import { GymsLoader } from "@/ui/presenters/loadout/GymsLoader";
import { GymsGate } from "./GymsGate";

/**
 * New gym and Edit gym (PER-247, canvas GY3 to GY7), each a pushed page behind
 * the Loadout gate. New gym starts with scan or pick; a scan's result is
 * confirmed, then lands ticked in the form, where the gym is named and saved.
 * Edit gym is the form, filled in, where a scan adds to what is ticked.
 *
 * A scan never saves a gym by itself: what it found is a guess until the
 * person has seen it (AC-2.3).
 */

const goBack = (router: ReturnType<typeof useRouter>) =>
  router.canGoBack()
    ? router.back()
    : router.replace("/(app)/(tabs)/train" as never);

function GatedPage(p: { title: string; children: ReactNode }) {
  const router = useRouter();
  const gate = useLoadoutGate();
  // The editor draws its own header, whose back button steps through its pages.
  if (gate.isResolved && gate.allowed) return <>{p.children}</>;
  return (
    <ScreenShell
      template="pushed"
      title={p.title}
      onBack={() => goBack(router)}
      testID="gym-editor-gate"
    >
      <GymsGate>{null}</GymsGate>
    </ScreenShell>
  );
}

export function NewGymContainer() {
  return (
    <GatedPage title="New gym">
      <GymEditor gym={null} />
    </GatedPage>
  );
}

export function EditGymContainer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <GatedPage title="Edit gym">
      <EditGym gymId={id} />
    </GatedPage>
  );
}

/** Reads the gym fresh, so the form never starts from an older kit. */
function EditGym({ gymId }: { gymId: string }) {
  const router = useRouter();
  const { gyms, isLoading, error, refresh } = useSavedGyms();
  const gym = gyms.find((g) => g.id === gymId) ?? null;
  if (gym) return <GymEditor key={gym.id} gym={gym} />;
  return (
    <ScreenShell
      template="pushed"
      title="Edit gym"
      onBack={() => goBack(router)}
      testID="gym-editor-screen"
    >
      {isLoading ? (
        <GymsLoader testID="gym-editor-loading" />
      ) : (
        <ErrorState
          message={
            error
              ? "Couldn't load your saved gyms. Check your connection and try again."
              : "This gym isn't in your list any more."
          }
          onRetry={error ? () => void refresh() : undefined}
          testID="gym-editor-error"
        />
      )}
    </ScreenShell>
  );
}

type Step = "start" | "found" | "form";
type Scanned = { draft: EquipmentScanDraft; photoUri: string };

function GymEditor({ gym }: { gym: SavedGym | null }) {
  const router = useRouter();
  const { api } = useAdapters();
  const online = useOnlineStatus();
  const catalogue = useEquipmentCatalogue();
  const gate = useLoadoutGate();

  const form = useForm<GymFormValues>({
    resolver: gymResolver,
    defaultValues: {
      name: gym?.name ?? "",
      equipmentTypeIds: [...(gym?.equipmentTypeIds ?? [])],
    },
  });
  const { control, clearErrors, getValues, setError, setValue } = form;
  const { errors, isSubmitting } = form.formState;
  const values = useWatch({ control }) as GymFormValues;
  const selectedIds = useMemo(
    () => new Set(values.equipmentTypeIds),
    [values.equipmentTypeIds],
  );

  const home: Step = gym ? "form" : "start";
  const [step, setStep] = useState<Step>(home);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanned, setScanned] = useState<Scanned | null>(null);
  const [removedIds, setRemovedIds] = useState<ReadonlySet<string>>(new Set());

  const scan = useEquipmentScan((draft, photoUri) => {
    setScanned({ draft, photoUri });
    setRemovedIds(new Set());
    setScanOpen(false);
    setStep("found");
  });
  const resetScan = scan.reset;
  const openScan = useCallback(() => {
    resetScan();
    setScanOpen(true);
  }, [resetScan]);
  /** Also fires when the sheet closes on a result, where it changes nothing. */
  const closeScan = useCallback(() => {
    setScanOpen(false);
    resetScan();
  }, [resetScan]);

  const setKit = useCallback(
    (ids: string[]) => {
      setValue("equipmentTypeIds", ids, { shouldDirty: true });
      clearErrors();
    },
    [setValue, clearErrors],
  );
  const onToggle = useCallback(
    (id: string) => {
      const kit = getValues("equipmentTypeIds");
      setKit(kit.includes(id) ? kit.filter((k) => k !== id) : [...kit, id]);
    },
    [getValues, setKit],
  );

  const onContinue = () => {
    if (scanned) {
      const found = scanDraftToEquipmentIds(scanned.draft, removedIds);
      setKit([...new Set([...getValues("equipmentTypeIds"), ...found])]);
    }
    setStep("form");
  };

  const leaveAfterSave = useLeaveAfterSave();
  const onSave = form.handleSubmit(async (submitted) => {
    const payload = {
      // Trimmed because names are compared on `lower(btrim(name))`: padding
      // would make two gyms that read the same.
      name: submitted.name.trim(),
      equipmentTypeIds: submitted.equipmentTypeIds,
    };
    const result = gym
      ? await api.updateSavedGym(gym.id, payload)
      : await api.createSavedGym(payload);
    if (result.ok) return leaveAfterSave(() => goBack(router));
    const nameError = gymNameError(result.error);
    if (nameError) setError("name", { type: "server", message: nameError });
    else
      setError("root", {
        type: "server",
        message:
          "Couldn't save those changes. Check your connection and try again.",
      });
  });

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const onDelete = async () => {
    if (!gym || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    const result = await api.deleteSavedGym(gym.id);
    if (result.ok) return leaveAfterSave(() => goBack(router));
    setDeleting(false);
    setDeleteError(
      "Couldn't delete that gym. Check your connection and try again.",
    );
  };

  // Past the first page, back steps through the pages; a swipe would leave
  // the editor and lose the draft.
  const inside = step !== home;
  useNoBackSwipeWhile(inside);
  const onBack = () => {
    if (!inside) return goBack(router);
    setStep(home);
  };

  return (
    <ScreenShell
      template="pushed"
      title={gym ? "Edit gym" : "New gym"}
      onBack={onBack}
      backDisabled={isSubmitting}
      testID="gym-editor-screen"
    >
      {step === "start" ? (
        <GymStartStep
          scanAvailable={online}
          onScan={openScan}
          onPick={() => setStep("form")}
        />
      ) : null}
      {step === "found" && scanned ? (
        <GymScanStep
          photoUri={scanned.photoUri}
          draft={scanned.draft}
          removedIds={removedIds}
          onToggle={(id) =>
            setRemovedIds((prev) => {
              const next = new Set(prev);
              if (!next.delete(id)) next.add(id);
              return next;
            })
          }
          onContinue={onContinue}
        />
      ) : null}
      {step === "form" ? (
        <GymFormStep
          mode={gym ? "edit" : "new"}
          name={values.name}
          nameError={messageAt(errors, "name") ?? null}
          selectedIds={selectedIds}
          formError={messageAt(errors, "root") ?? null}
          groups={catalogue.groups}
          equipmentLoading={catalogue.isLoading}
          saving={isSubmitting}
          scanAvailable={online}
          onName={(name) => {
            setValue("name", name, { shouldDirty: true });
            clearErrors();
          }}
          onToggle={onToggle}
          onRetryEquipment={() => void catalogue.refresh()}
          onScan={openScan}
          onDelete={() => {
            setDeleteError(null);
            setDeleteOpen(true);
          }}
          onSave={() => void onSave()}
        />
      ) : null}

      <EquipmentScanSheetPresenter
        visible={scanOpen}
        onClose={closeScan}
        stage={scan.stage}
        draft={null}
        deselectedIds={removedIds}
        errorKind={scan.errorKind}
        hasCameraPermission={scan.hasCameraPermission}
        offline={!online}
        onRequestPermission={scan.onRequestPermission}
        onTakePhoto={scan.onTakePhoto}
        onPickFromLibrary={scan.onPickFromLibrary}
        onToggleDetection={() => {}}
        onUseDraft={() => {}}
        onRetry={scan.reset}
        onPickManually={() => {
          closeScan();
          setStep("form");
        }}
        onUpgrade={gate.onUpgrade}
      />
      {gym ? (
        <GymDeleteSheet
          visible={deleteOpen}
          gymName={gym.name}
          deleting={deleting}
          error={deleteError}
          onDelete={() => void onDelete()}
          onClose={() => setDeleteOpen(false)}
        />
      ) : null}
    </ScreenShell>
  );
}
