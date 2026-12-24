import { useCallback, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { useLeaveAfterSave } from "@/ui/hooks/useLeaveAfterSave";
import {
  LogClientWeightPresenter,
  type LogClientWeightSaveInput,
} from "@/ui/presenters/LogClientWeightPresenter";
import { useT } from "@/ui/hooks/useT";

/**
 * <LogClientWeightContainer> — wires the coach log-weight form (weight +
 * optional body fat) to POST /trainers/me/clients/:clientId/measurements
 * (`api.logClientWeight`). Reads the client id (and optional name) from the
 * route params. On success it briefly shows "Logged ✓" then pops back to the
 * client detail.
 */
export function LogClientWeightContainer() {
  const t = useT();
  const router = useRouter();
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const { api } = useAdapters();
  // The coach's own weight-display preference (PER-98). Keyed below so a
  // profile that resolves after mount still starts the toggle on it.
  const defaultUnit = useProfilePage().payload?.profile.weightUnit;

  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const [failed, setFailed] = useState(false);

  const leaveAfterSave = useLeaveAfterSave();

  const onBack = useCallback(() => {
    if (router.canGoBack()) router.back();
  }, [router]);

  const onSave = useCallback(
    async ({ weightKg, bodyFatPercentage }: LogClientWeightSaveInput) => {
      if (!id) return;
      setSaving(true);
      setFailed(false);
      const result = await api.logClientWeight(id, {
        weightKg,
        ...(bodyFatPercentage != null ? { bodyFatPercentage } : {}),
      });
      setSaving(false);
      if (result.ok) {
        setSuccess(true);
        setTimeout(() => leaveAfterSave(onBack), 800);
      } else {
        setFailed(true);
      }
    },
    [api, id, leaveAfterSave, onBack],
  );

  return (
    <LogClientWeightPresenter
      key={defaultUnit ?? "pending"}
      defaultUnit={defaultUnit}
      clientName={name ?? null}
      saving={saving}
      success={success}
      error={failed ? t("coach:logWeight.failed") : null}
      onSave={onSave}
      onBack={onBack}
    />
  );
}
