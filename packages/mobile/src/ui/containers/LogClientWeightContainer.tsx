import { useCallback, useEffect, useRef, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import {
  LogClientWeightPresenter,
  type LogClientWeightSaveInput,
} from "@/ui/presenters/LogClientWeightPresenter";

/**
 * <LogClientWeightContainer> — wires the coach log-weight form (weight +
 * optional body fat) to POST /trainers/me/clients/:clientId/measurements
 * (`api.logClientWeight`). Reads the client id (and optional name) from the
 * route params. On success it briefly shows "Logged ✓" then pops back to the
 * client detail.
 */
export function LogClientWeightContainer() {
  const router = useRouter();
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const { api } = useAdapters();
  // The coach's own weight-display preference (PER-98). Keyed below so a
  // profile that resolves after mount still starts the toggle on it.
  const defaultUnit = useProfilePage().payload?.profile.weightUnit;

  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Once the coach has left, going back would close the page they went to.
  const leftRef = useRef(false);
  const backTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  useEffect(() => {
    leftRef.current = false;
    return () => {
      leftRef.current = true;
      clearTimeout(backTimer.current);
    };
  }, []);

  const onBack = useCallback(() => {
    if (router.canGoBack()) router.back();
  }, [router]);

  const onSave = useCallback(
    async ({ weightKg, bodyFatPercentage }: LogClientWeightSaveInput) => {
      if (!id) return;
      setSaving(true);
      setError(null);
      const result = await api.logClientWeight(id, {
        weightKg,
        ...(bodyFatPercentage != null ? { bodyFatPercentage } : {}),
      });
      if (leftRef.current) return;
      setSaving(false);
      if (result.ok) {
        setSuccess(true);
        backTimer.current = setTimeout(() => {
          if (router.canGoBack()) router.back();
        }, 800);
      } else {
        setError("Couldn't log the weight. Please try again.");
      }
    },
    [api, id, router],
  );

  return (
    <LogClientWeightPresenter
      key={defaultUnit ?? "pending"}
      defaultUnit={defaultUnit}
      clientName={name ?? null}
      saving={saving}
      success={success}
      error={error}
      onSave={onSave}
      onBack={onBack}
    />
  );
}
