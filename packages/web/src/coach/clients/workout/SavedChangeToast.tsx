import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useT } from "@/lib/useT";
import { Toast } from "../../ui/parts";
import { readSavedChange, type SavedWorkoutChange } from "./openClientWorkout";

const SHOWN_MS = 6000;

/**
 * C13f: "Saved as Sam's version of Upper B. Sam will get a notification."
 * On the page the editor goes back to. It's said once: the change is taken
 * out of the router's state, so a reload doesn't say it again.
 */
export function SavedChangeToast({ clientFirst }: { clientFirst: string }) {
  const t = useT();
  const navigate = useNavigate();
  const { state, pathname, search } = useLocation();
  const arrived = readSavedChange(state);
  const [saved, setSaved] = useState<SavedWorkoutChange | null>(arrived);
  if (arrived && arrived !== saved) setSaved(arrived);

  useEffect(() => {
    if (arrived)
      void navigate(`${pathname}${search}`, { replace: true, state: null });
  }, [arrived, navigate, pathname, search]);
  useEffect(() => {
    // Not before the router's state is cleared, or it would come back.
    if (!saved || arrived) return;
    const timer = window.setTimeout(() => setSaved(null), SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [saved, arrived]);

  if (!saved) return null;
  const words = { name: clientFirst, workout: saved.workoutName };
  return (
    <Toast
      text={
        saved.scope === "client"
          ? t("webCoachTools:clientWorkout.savedVersion", words)
          : saved.scope === "next"
            ? t("webCoachTools:clientWorkout.savedNext", words)
            : saved.scope === "library"
              ? t("webCoachTools:clientWorkout.savedLibrary", words)
              : t("webCoachTools:clientWorkout.savedEveryone", {
                  ...words,
                  count: saved.clientsChanged,
                })
      }
    />
  );
}
