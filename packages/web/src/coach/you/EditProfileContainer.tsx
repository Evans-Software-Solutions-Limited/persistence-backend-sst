import { useState } from "react";
import { useForm } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { applyServerErrors } from "@/lib/form";
import { isCoachApiError } from "../api/coachApi";
import type { CoachProfile } from "../api/types";
import { coachKeys } from "../hooks/coachQueries";
import { useYouApi, youKeys } from "./api";
import { EditProfileDialog } from "./EditProfileDialog";
import { profileResolver, type ProfileValues } from "./profileForm";

/**
 * Edit profile (C9a, PER-217). Mounted only while the dialog is open, so the
 * form starts from the current name each time. Saves through the app's own
 * `PATCH /profile`, which only ever edits the signed-in coach's row.
 */
export function EditProfileContainer({
  name,
  onClose,
}: {
  name: string;
  onClose: () => void;
}) {
  const api = useYouApi();
  const queryClient = useQueryClient();
  const form = useForm<ProfileValues>({
    resolver: profileResolver,
    defaultValues: { fullName: name },
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = form.handleSubmit(async (values) => {
    setBusy(true);
    setError(null);
    try {
      const saved = await api.updateProfile({
        fullName: values.fullName.trim(),
      });
      queryClient.setQueryData<CoachProfile>(coachKeys.profile, (old) =>
        old ? { ...old, fullName: saved.fullName } : old,
      );
      // The practice summary carries the name and the setup checklist.
      void queryClient.invalidateQueries({ queryKey: youKeys.practice });
      onClose();
    } catch (e) {
      if (
        applyServerErrors(e, form.setError, { fullName: { field: "fullName" } })
      ) {
        return;
      }
      setError(
        isCoachApiError(e) && e.offline
          ? "You're offline. Saving needs a connection; your change is still here."
          : "We couldn't save your profile. Try again.",
      );
    } finally {
      setBusy(false);
    }
  });

  return (
    <EditProfileDialog
      name={form.register("fullName")}
      nameError={form.formState.errors.fullName?.message ?? null}
      error={error}
      busy={busy}
      onSubmit={() => void submit()}
      onClose={onClose}
    />
  );
}
