import { useState, type ReactNode } from "react";
import { t } from "@persistence/i18n";
import { useForm } from "react-hook-form";
import { Type } from "@sinclair/typebox";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { messageAt, schemaResolver } from "@/lib/form";
import { useLanguage } from "@/lib/useT";
import type { RosterClient } from "../api/types";
import { isCoachApiError } from "../api/coachApi";
import { COACH_NETWORK_MODE } from "../hooks/coachQueries";
import { firstName } from "../lib/people";
import { useLibraryApi } from "../library/api";
import { AssignProgrammeContainer } from "../library/AssignProgrammeContainer";
import { libraryKeys, useProgrammes } from "../library/queries";
import type { ProgramDetail } from "../library/types";
import { Toast } from "../ui/parts";
import { PickProgrammeDialog } from "./ClientProgrammes";
import { clientProgrammes, type ClientProgramme } from "./programmes";
import "../library/library.css";

/**
 * PER-203: Assign from the client header (K2a "+ Assign") and the Overview
 * Programmes card. The same two steps as the Training tab's "+ Assign"
 * (PER-140): pick a programme, then PER-152's Assign dialog with this client
 * already picked (no start date, in order with Next).
 */

interface PickValues {
  programmeId: string;
}

const pickResolver = schemaResolver<PickValues>(
  Type.Object({
    programmeId: Type.String({
      minLength: 1,
      errorMessage: () => t("webCoach:clientProgrammes.pickProgramme"),
    }),
  }),
);

/** `start()` opens the flow; render `element` once on the page. */
export function useAssignFromClient(client: RosterClient): {
  start: () => void;
  element: ReactNode;
} {
  const list = useProgrammes();
  const queryClient = useQueryClient();
  const [step, setStep] = useState<"closed" | "pick" | "assign">("closed");
  const [toast, setToast] = useState<string | null>(null);
  const form = useForm<PickValues>({
    resolver: pickResolver,
    defaultValues: { programmeId: "" },
  });
  const picked = form.watch("programmeId");

  const element = (
    <>
      {step === "pick" && (
        <PickProgrammeDialog
          clientFirst={firstName(client.name)}
          programmes={
            list.data ? list.data.filter((p) => p.workoutCount > 0) : null
          }
          selected={picked}
          fieldError={messageAt(form.formState.errors, "programmeId") ?? null}
          onPick={(id) =>
            form.setValue("programmeId", id, {
              shouldValidate: form.formState.isSubmitted,
            })
          }
          onNext={() => void form.handleSubmit(() => setStep("assign"))()}
          onClose={() => setStep("closed")}
        />
      )}
      {step === "assign" && (
        <AssignProgrammeContainer
          programmeId={picked}
          initialClientIds={[client.id]}
          onDone={(message) => {
            setStep("closed");
            setToast(message);
            void queryClient.invalidateQueries({
              queryKey: ["coach", "client-single-workouts", client.id],
            });
          }}
          onClose={() => setStep("closed")}
        />
      )}
      {toast && <Toast text={toast} />}
    </>
  );

  return {
    start: () => {
      setToast(null);
      form.reset({ programmeId: "" });
      setStep("pick");
    },
    element,
  };
}

/** A programme deleted meanwhile reads as not found: skip it, quietly. */
const isGone = (e: unknown) => isCoachApiError(e) && e.status === 404;

/**
 * Every programme this coach has the client on, from the same reads (and
 * query keys) as the Training tab's Programmes and the Library.
 * `fetch: false` only reads what another part of the page fetches (PER-204:
 * Coach changes beside the Programmes slot), so the reads aren't doubled.
 */
export function useClientProgrammes(
  clientId: string,
  { fetch = true }: { fetch?: boolean } = {},
): {
  status: "loading" | "error" | "ready";
  programmes: ClientProgramme[];
  retry: () => void;
} {
  // The programmes' lines are made here, so callers render with the language.
  useLanguage();
  const api = useLibraryApi();
  const list = useProgrammes(fetch);
  const liveIds = (list.data ?? [])
    .filter((p) => p.activeClientCount > 0)
    .map((p) => p.id);
  const details = useQueries({
    queries: liveIds.map((id) => ({
      queryKey: libraryKeys.programme(id),
      queryFn: () => api.programme(id),
      networkMode: COACH_NETWORK_MODE,
      enabled: fetch,
    })),
  });
  const failed =
    list.isError || details.some((d) => d.isError && !isGone(d.error));
  const loading = list.isPending || details.some((d) => d.isPending);
  const loaded = details
    .map((d) => d.data)
    .filter((d): d is ProgramDetail => d !== undefined);
  return {
    status: failed ? "error" : loading ? "loading" : "ready",
    programmes: clientProgrammes(loaded, clientId),
    retry: () => {
      void list.refetch();
      for (const d of details) if (d.isError) void d.refetch();
    },
  };
}
