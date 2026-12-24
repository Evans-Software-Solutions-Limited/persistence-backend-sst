import { useState } from "react";
import { t } from "@persistence/i18n";
import { getApiBaseUrl } from "@/adapters/api";
import { updateProfileCommand } from "@/application/commands/update-profile.command";
import { logMeasurementCommand } from "@/application/commands/log-measurement.command";
import { processSyncQueue } from "@/application/commands/sync.command";
import type { ProfilePageProfile } from "@/domain/models/profilePage";
import {
  KG_PER_LB,
  localDayISO,
  plainNumber,
  weightInUnit,
} from "@/shared/utils";
import {
  formatHeightInput,
  parseHeightInput,
  type HeightInputFormat,
} from "@/shared/utils/height-input";
import { isIsoDateString } from "@/shared/utils/date";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";
import { useRewriteNumbers } from "./useRewriteNumbers";
import { parseTypedNumber } from "@/shared/utils/typed-number";

export type FuelProfileField = "age" | "gender" | "height" | "weight";
type Profile = Pick<
  ProfilePageProfile,
  "dateOfBirth" | "gender" | "heightCm" | "heightUnit" | "weightUnit"
>;
export type FuelProfileEditorState = {
  field: FuelProfileField;
  value: string;
  inches: string;
  error: string | null;
  heightFormat?: HeightInputFormat;
  heightCm?: number | null;
};

/** The error is kept as a function, so it follows a change of language. */
type Draft = Omit<FuelProfileEditorState, "error"> & {
  error: (() => string) | null;
};

/** Keep accepted edits visible while their offline mutations await sync. */
export function useFuelProfileEditor(
  profile: Profile | null,
  weightKg: number | null,
  onSaved?: () => void,
) {
  const { storage, auth } = useAdapters();
  const { session } = useAuth();
  const [saved, setSaved] = useState<{
    userId: string;
    profile: Partial<Profile>;
    weightKg?: number;
  } | null>(null);
  const ownSaved = saved?.userId === session?.userId ? saved : null;
  const current = profile ? { ...profile, ...ownSaved?.profile } : null;
  const weight = ownSaved?.weightKg ?? weightKg;
  const [editor, setEditor] = useState<Draft | null>(null);
  useRewriteNumbers((again) =>
    setEditor((old) =>
      old && (old.field === "weight" || old.field === "height")
        ? { ...old, value: again(old.value), inches: again(old.inches) }
        : old,
    ),
  );

  const open = (field: FuelProfileField) => {
    const heightFormat = current?.heightUnit ?? "cm";
    const height = formatHeightInput(current?.heightCm ?? null, heightFormat);
    const value =
      field === "age"
        ? (current?.dateOfBirth ?? "")
        : field === "gender"
          ? (current?.gender ?? "")
          : field === "weight"
            ? weight === null
              ? ""
              : plainNumber(weightInUnit(weight, current?.weightUnit ?? "kg"))
            : height.value;
    setEditor({
      field,
      value,
      inches: height.inches,
      heightFormat,
      heightCm: current?.heightCm ?? null,
      error: null,
    });
  };
  const change = (value: string, inches = false) =>
    setEditor((old) =>
      old
        ? {
            ...old,
            [inches ? "inches" : "value"]: value,
            heightCm: undefined,
            error: null,
          }
        : old,
    );
  const changeHeightFormat = (heightFormat: HeightInputFormat) =>
    setEditor((old) => {
      if (!old || old.field !== "height") return old;
      const cm =
        old.heightCm !== undefined
          ? old.heightCm
          : parseHeightInput(
              old,
              old.heightFormat ?? current?.heightUnit ?? "cm",
            );
      if (cm === null && (old.value.trim() || old.inches.trim()))
        return {
          ...old,
          error: () => t("fuel:profile.error.unitSwitch"),
        };
      return {
        ...old,
        ...formatHeightInput(cm, heightFormat),
        heightFormat,
        heightCm: cm,
        error: null,
      };
    });
  const close = () => setEditor(null);
  const save = () => {
    if (!editor) return;
    const reject = (error: () => string) => setEditor({ ...editor, error });
    const userId = session?.userId;
    if (!userId || !current)
      return reject(() => t("fuel:profile.error.loading"));
    const value = editor.value.trim();
    const patch: Partial<Profile> = {};
    let nextWeight: number | undefined;
    if (editor.field === "age") {
      if (!isIsoDateString(value) || value >= localDayISO())
        return reject(() => t("fuel:profile.error.dob"));
      patch.dateOfBirth = value;
    } else if (editor.field === "gender") {
      if (value !== "male" && value !== "female" && value !== "other")
        return reject(() => t("fuel:profile.error.sex"));
      patch.gender = value;
    } else if (editor.field === "height") {
      const format = editor.heightFormat ?? current.heightUnit;
      const cm =
        editor.heightCm !== undefined
          ? editor.heightCm
          : parseHeightInput(editor, format);
      if (cm === null) return reject(() => t("fuel:profile.error.height"));
      patch.heightCm = cm;
      const heightUnit = format === "in" || format === "ftin" ? "ftin" : "cm";
      if (heightUnit !== current.heightUnit) patch.heightUnit = heightUnit;
    } else {
      const number = parseTypedNumber(value);
      if (number === null || number <= 0)
        return reject(() => t("fuel:profile.error.positive"));
      nextWeight = current.weightUnit === "lb" ? number * KG_PER_LB : number;
    }
    try {
      const result =
        nextWeight === undefined
          ? updateProfileCommand({ storage, userId }, patch)
          : logMeasurementCommand(
              { storage, userId, day: localDayISO() },
              { weightKg: nextWeight },
            );
      if (!result.ok) {
        const message = Object.values(result.error.fields)[0];
        return reject(() => message);
      }
      setSaved({
        userId,
        profile: { ...ownSaved?.profile, ...patch },
        weightKg: nextWeight ?? ownSaved?.weightKg,
      });
      close();
      onSaved?.();
      void processSyncQueue(storage, auth, getApiBaseUrl()).catch(() => {
        /* Accepted offline writes remain queued. */
      });
    } catch {
      reject(() => t("fuel:profile.error.saveFailed"));
    }
  };
  return {
    profile: current,
    weightKg: weight,
    editor: editor && { ...editor, error: editor.error?.() ?? null },
    open,
    change,
    changeHeightFormat,
    close,
    save,
  };
}
