import { useState } from "react";
import { useForm } from "react-hook-form";
import { Type } from "@sinclair/typebox";
import { useQueries, useQuery } from "@tanstack/react-query";
import { messageAt, schemaResolver } from "@/lib/form";
import type { RosterClient } from "../api/types";
import { isCoachApiError } from "../api/coachApi";
import { COACH_NETWORK_MODE } from "../hooks/coachQueries";
import { firstName } from "../lib/people";
import { useLibraryApi } from "../library/api";
import { AssignProgrammeContainer } from "../library/AssignProgrammeContainer";
import { libraryKeys, useProgrammes } from "../library/queries";
import type { ProgramDetail } from "../library/types";
import { Toast } from "../ui/parts";
import { ClientProgrammesView, PickProgrammeDialog } from "./ClientProgrammes";
import { clientProgrammes, singleWorkouts } from "./programmes";
import "../library/library.css";

export const PICK_PROGRAMME = "Pick a programme.";

interface PickValues {
  programmeId: string;
}

const pickResolver = schemaResolver<PickValues>(
  Type.Object({
    programmeId: Type.String({ minLength: 1, errorMessage: PICK_PROGRAMME }),
  }),
);

/** The client's open single workouts, under the coach key (dropped on sign-out). */
const assignmentsKey = (clientId: string) =>
  ["coach", "client-single-workouts", clientId] as const;

/** A programme deleted meanwhile reads as not found: skip it, quietly. */
const isGone = (e: unknown) => isCoachApiError(e) && e.status === 404;

/**
 * PER-140: fills the C3.1 Training tab's Programmes slot on the web. Reads
 * the programme list, then the detail of each programme with clients on it
 * (shared with the Library through the same query keys), and the client's
 * open single workouts (`?scope=single`). "+ Assign" picks a programme and opens PER-152's Assign
 * dialog with this client already picked: no start date, sequence mode.
 */
export function ClientProgrammesContainer({
  client,
}: {
  client: RosterClient;
}) {
  const api = useLibraryApi();
  const list = useProgrammes();
  const liveIds = (list.data ?? [])
    .filter((p) => p.activeClientCount > 0)
    .map((p) => p.id);
  const details = useQueries({
    queries: liveIds.map((id) => ({
      queryKey: libraryKeys.programme(id),
      queryFn: () => api.programme(id),
      networkMode: COACH_NETWORK_MODE,
    })),
  });
  const open = useQuery({
    queryKey: assignmentsKey(client.id),
    queryFn: () => api.clientSingleWorkouts(client.id),
    networkMode: COACH_NETWORK_MODE,
  });

  const [step, setStep] = useState<"closed" | "pick" | "assign">("closed");
  const [toast, setToast] = useState<string | null>(null);
  const form = useForm<PickValues>({
    resolver: pickResolver,
    defaultValues: { programmeId: "" },
  });
  const picked = form.watch("programmeId");

  const failed =
    list.isError ||
    open.isError ||
    details.some((d) => d.isError && !isGone(d.error));
  const loading =
    list.isPending || open.isPending || details.some((d) => d.isPending);
  const loaded = details
    .map((d) => d.data)
    .filter((d): d is ProgramDetail => d !== undefined);

  function retry() {
    void list.refetch();
    void open.refetch();
    for (const d of details) if (d.isError) void d.refetch();
  }

  return (
    <>
      <ClientProgrammesView
        status={failed ? "error" : loading ? "loading" : "ready"}
        programmes={clientProgrammes(loaded, client.id)}
        singles={singleWorkouts(open.data ?? [])}
        fallbackLine={client.programLabel ?? "No programme"}
        onAssign={() => {
          form.reset({ programmeId: "" });
          setStep("pick");
        }}
        onRetry={retry}
      />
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
            void open.refetch();
          }}
          onClose={() => setStep("closed")}
        />
      )}
      {toast && <Toast text={toast} />}
    </>
  );
}
