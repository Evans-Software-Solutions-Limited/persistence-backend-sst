import { t } from "@persistence/i18n";
import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import {
  withEveryArea,
  type SharingArea,
  type SharingAreas,
} from "@/domain/models/sharingAreas";
import { CONSENT_VERSION } from "@/domain/models/consent";
import type { ApiError } from "@/shared/errors";
import {
  coachSharingResolver,
  type CoachSharingValues,
} from "@/ui/forms/inviteForms";
import { CoachSharingSection } from "@/ui/presenters/coaching/CoachSharingSection";

/**
 * <CoachSharingContainer> — the Coach tab's "<coach> can see" rows (PER-212).
 * A react-hook-form over the six areas, seeded from the coach's current
 * sharing (`GET /users/me/coaching`), saved with
 * `PUT /clients/me/relationships/:id/sharing`. A save goes into the coach
 * list, so every screen reads the new choice at once; switching to another coach
 * resets the rows to theirs. PER-239: every save sends `CONSENT_VERSION`,
 * the consent copy this build shows; the server logs it and stores Sleep
 * only from `v2-2026-12` or later.
 */
export function CoachSharingContainer(p: {
  relationshipId: string;
  firstName: string;
  sharing: SharingAreas;
  /** After a save, with the areas the server kept, for the coach list. */
  onSaved(areas: SharingAreas): void;
}) {
  const { api } = useAdapters();
  const online = useOnlineStatus();
  const form = useForm<CoachSharingValues>({
    resolver: coachSharingResolver,
    defaultValues: { areas: { ...p.sharing } },
  });
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  // Another coach, or the server's choice changed: start from theirs.
  const key = `${p.relationshipId}:${JSON.stringify(p.sharing)}`;
  useEffect(() => {
    form.reset({ areas: { ...p.sharing } });
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const areas = form.watch("areas");

  const onToggle = useCallback(
    (area: SharingArea) =>
      form.setValue(`areas.${area}`, !form.getValues(`areas.${area}`), {
        shouldDirty: true,
      }),
    [form],
  );

  const onToggleAll = useCallback(
    (on: boolean) =>
      form.setValue("areas", withEveryArea(form.getValues("areas"), on), {
        shouldDirty: true,
      }),
    [form],
  );

  const save = useCallback(
    async (values: CoachSharingValues) => {
      if (!online) return;
      setIsSaving(true);
      setError(null);
      const result = await api.updateCoachSharing(
        p.relationshipId,
        values.areas,
        CONSENT_VERSION,
      );
      setIsSaving(false);
      if (result.ok) {
        form.reset({ areas: { ...result.value.areas } });
        p.onSaved(result.value.areas);
        return;
      }
      setError(result.error);
    },
    [api, online, form, p],
  );

  return (
    <CoachSharingSection
      firstName={p.firstName}
      saved={p.sharing}
      areas={areas}
      onToggle={onToggle}
      onToggleAll={onToggleAll}
      dirty={form.formState.isDirty}
      isSaving={isSaving}
      isOffline={!online}
      errorMessage={error ? saveErrorCopy(error, p.firstName) : ""}
      onSave={() => void form.handleSubmit(save)()}
    />
  );
}

/** Inline copy for a failed save. */
export function saveErrorCopy(e: ApiError, coachFirstName: string): string {
  if (e.code === "network" || e.code === "timeout") {
    return t("coach:share.saveOffline");
  }
  if ("status" in e && e.status === 404) {
    return t("coach:share.ended", { name: coachFirstName });
  }
  return t("coach:share.saveFailed");
}
