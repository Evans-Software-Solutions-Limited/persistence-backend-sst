import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, Switch } from "react-native";
import { Text, View } from "@tamagui/core";
import { useForm } from "react-hook-form";
import { BottomSheet } from "@/ui/components/foundation/BottomSheet";
import { Btn } from "@/ui/components/foundation/Btn";
import { Avatar } from "@/ui/components/foundation/Avatar";
import { toneHex } from "@/ui/components/foundation/tones";
import { IconCheck } from "@/ui/components/icons";
import { useAssignProgramSheet } from "@/state/assign-program-sheet";
import { useUserMode } from "@/state/user-mode";
import { useGetTrainerClients } from "@/ui/hooks/useGetTrainerClients";
import { useGetPrograms } from "@/ui/hooks/useGetPrograms";
import { useAdapters } from "@/ui/hooks/useAdapters";
import type { TrainerClient } from "@/domain/models/trainerClient";
import type { ProgramSummary } from "@/domain/models/program";
import { firstName } from "@/domain/services/coachClientProfiles.service";
import {
  ME,
  assignProgramAccepts,
  assignProgramResolver,
  startsInOrderLine,
  type AssignProgramValues,
} from "@/ui/forms/assignProgramForms";

/** Concrete track colour for the visibility Switches (RN consumer, not Tamagui). */
const SWITCH_ON = toneHex("trainer").base;

/**
 * <AssignProgramSheet> — root-mounted coach assign flow (specs/19-programs
 * STORY-003 + T-19.3.5, canvas C2d). Driven by `useAssignProgramSheet`,
 * which opens it in one of two modes:
 *  - **program-anchored** (`openSheet(programId)`, Programs editor): programme
 *    fixed → pick **Me** (listed first, PER-140) or an active CLIENT.
 *  - **client-anchored** (`openForClient(clientId)`, Client Detail): client
 *    fixed → pick a PROGRAMME.
 *
 * PER-140 (Brad, 29 Nov): there's no start date. Every assignment runs in
 * programme order with Next (`sequence` mode, PER-112): the client call sends
 * no `startDate`, and "Me" uses `POST /users/me/program-assignments`. The two
 * visibility toggles stay. The form is react-hook-form + TypeBox.
 *
 * Assign is a DIRECT online call — coach writes aren't queued (the server
 * creates the workouts in one tx). Domain failures map from
 * `ProgramApiError.programCode` to friendly copy. Mounted at root
 * (feedback_sheets_mount_at_root) so it overlays the tab bar.
 */

/** Map an assign failure code to friendly copy. Exported for unit testing. */
export function assignErrorCopy(
  programCode: string | undefined,
  forMe = false,
): string {
  switch (programCode) {
    case "already_assigned":
      return forMe
        ? "You already have this programme live."
        : "This client already has this programme active.";
    case "PROGRAM_EMPTY":
      return "Add workouts to this programme before assigning it.";
    case "not_your_client":
      return "You can only assign programmes to your active clients.";
    case "not_found":
      return "This programme no longer exists.";
    case "planning_not_available":
      return "Planning your own training needs a coach account.";
    case "coach_subscription_required":
      return "Planning your own training needs an active coach plan.";
    default:
      return "Couldn't assign the programme. Please try again.";
  }
}

function SectionLabel({ children }: { children: string }) {
  return (
    <Text
      fontFamily="$display"
      fontSize={10.5}
      fontWeight="600"
      letterSpacing={1.7}
      textTransform="uppercase"
      color="$text3"
    >
      {children}
    </Text>
  );
}

/** A selectable row (Me, client or programme) in the picker. */
function PickerRow({
  title,
  subtitle,
  selected,
  onPress,
  avatarInitials,
  tone = "trainer",
  testID,
}: {
  title: string;
  subtitle?: string;
  selected: boolean;
  onPress: () => void;
  avatarInitials?: string;
  /** C2d: "Me" is cyan (primary); clients are violet (trainer). */
  tone?: "trainer" | "primary";
  testID?: string;
}) {
  const accent = tone === "primary" ? "$primary" : "$accentTrainer";
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      testID={testID}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        padding={12}
        borderRadius={12}
        borderWidth={1}
        borderColor={selected ? accent : "$border"}
        backgroundColor={
          selected
            ? tone === "primary"
              ? "$primaryDim"
              : "$accentTrainerDim"
            : "$surface2"
        }
      >
        {avatarInitials ? (
          <Avatar initials={avatarInitials} size={36} tone={tone} />
        ) : null}
        <View flex={1} minWidth={0}>
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={14}
            color="$text"
            numberOfLines={1}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text fontFamily="$body" fontSize={11} color="$text3">
              {subtitle}
            </Text>
          ) : null}
        </View>
        {selected ? <IconCheck size={16} color={toneHex(tone).base} /> : null}
      </View>
    </Pressable>
  );
}

/** The form's starting values for an anchor (or the closed sheet). */
function defaults(
  programId: string | null,
  clientId: string | null,
): AssignProgramValues {
  return {
    target: clientId ?? "",
    programId: programId ?? "",
    showInPlan: true,
    showInLibrary: true,
  };
}

export function AssignProgramSheet() {
  const open = useAssignProgramSheet((s) => s.open);
  const anchoredProgramId = useAssignProgramSheet((s) => s.programId);
  const anchoredClientId = useAssignProgramSheet((s) => s.clientId);
  const onAssigned = useAssignProgramSheet((s) => s.onAssigned);
  const closeSheet = useAssignProgramSheet((s) => s.closeSheet);

  const { api } = useAdapters();
  // Root-mounted (feedback_sheets_mount_at_root) and coach-only: gate on
  // `open` AND trainer eligibility. Without the eligibility check, EVERY
  // athlete's cold launch fired `/trainers/me/clients` + `/trainers/me/
  // programs`, both of which can only ever 403 for a non-trainer — pure
  // waste against the launch-time concurrency budget (launch fan-out
  // reduction). Same eligibility source `ProfileDrawerContainer` uses.
  const isTrainerEligible = useUserMode((s) => s.isTrainerEligible);
  const fetchEnabled = open && isTrainerEligible;
  const clientsState = useGetTrainerClients(fetchEnabled);
  const programsState = useGetPrograms(fetchEnabled);

  // client-anchored ⇒ pick a programme; otherwise ⇒ pick Me or a client.
  const clientAnchored = anchoredClientId !== null;

  const activeClients = useMemo(
    () => (clientsState.data ?? []).filter((c) => c.status === "active"),
    [clientsState.data],
  );
  const programmes = useMemo(
    () => programsState.data ?? [],
    [programsState.data],
  );

  const form = useForm<AssignProgramValues>({
    resolver: assignProgramResolver,
    defaultValues: defaults(anchoredProgramId, anchoredClientId),
  });
  const values = form.watch();
  const { reset, setValue } = form;
  const [error, setError] = useState<string | null>(null);

  // Start each open from its anchor; clear everything on close.
  useEffect(() => {
    reset(defaults(anchoredProgramId, anchoredClientId));
    setError(null);
  }, [open, anchoredProgramId, anchoredClientId, reset]);

  const submitting = form.formState.isSubmitting;
  const canAssign = assignProgramAccepts(values) && !submitting;

  const targetClient = activeClients.find((c) => c.id === values.target);
  const who =
    values.target === ME
      ? ME
      : targetClient
        ? firstName(targetClient.name)
        : null;

  const submit = useCallback(
    async (v: AssignProgramValues) => {
      setError(null);
      const forMe = v.target === ME;
      const result = forMe
        ? await api.assignProgramToMe({
            programId: v.programId,
            showInPlan: v.showInPlan,
            showInLibrary: v.showInLibrary,
          })
        : await api.assignProgram(v.programId, {
            clientId: v.target,
            showInPlan: v.showInPlan,
            showInLibrary: v.showInLibrary,
          });
      if (result.ok) {
        onAssigned?.();
        closeSheet();
        return;
      }
      setError(assignErrorCopy(result.error.programCode, forMe));
    },
    [api, onAssigned, closeSheet],
  );

  return (
    <BottomSheet
      visible={open}
      onClose={closeSheet}
      title="Assign programme"
      accent="trainer"
      height="default"
    >
      <View gap={16} testID="assign-program-sheet">
        {/* Picker — programme (client-anchored) or Me / client (program-anchored). */}
        {clientAnchored ? (
          <View gap={8}>
            <SectionLabel>Programme</SectionLabel>
            {programmes.length === 0 ? (
              <Text fontFamily="$body" fontSize={13} color="$text3">
                No programmes yet — create one from the Programmes tab.
              </Text>
            ) : (
              programmes.map((p: ProgramSummary) => (
                <PickerRow
                  key={p.id}
                  title={p.name}
                  subtitle={
                    p.durationWeeks !== null
                      ? `${p.durationWeeks} wks · ${p.daysPerWeek} days/wk`
                      : `Ongoing · ${p.daysPerWeek} days/wk`
                  }
                  selected={p.id === values.programId}
                  onPress={() =>
                    setValue("programId", p.id, { shouldValidate: true })
                  }
                  testID={`assign-program-${p.id}`}
                />
              ))
            )}
          </View>
        ) : (
          <View gap={8}>
            <SectionLabel>Assign to</SectionLabel>
            {/* C2d: "Me" always first, in cyan; clients follow in violet. */}
            <PickerRow
              title="Me"
              subtitle="Your own training · in athlete mode"
              avatarInitials="ME"
              tone="primary"
              selected={values.target === ME}
              onPress={() => setValue("target", ME, { shouldValidate: true })}
              testID="assign-client-me"
            />
            {activeClients.length === 0 ? (
              <Text fontFamily="$body" fontSize={13} color="$text3">
                No active clients yet — invite one from the Clients tab.
              </Text>
            ) : (
              activeClients.map((c: TrainerClient) => (
                <PickerRow
                  key={c.id}
                  title={c.name}
                  avatarInitials={c.initials}
                  selected={c.id === values.target}
                  onPress={() =>
                    setValue("target", c.id, { shouldValidate: true })
                  }
                  testID={`assign-client-${c.id}`}
                />
              ))
            )}
          </View>
        )}

        {/* Visibility toggles. */}
        <ToggleRow
          label="Show in training plan"
          value={values.showInPlan}
          onValueChange={(v) => setValue("showInPlan", v)}
          testID="assign-toggle-plan"
        />
        <ToggleRow
          label="Show in workouts library"
          value={values.showInLibrary}
          onValueChange={(v) => setValue("showInLibrary", v)}
          testID="assign-toggle-library"
        />

        {/* No start date: it runs in programme order with Next. */}
        <Text
          fontFamily="$body"
          fontSize={12}
          color="$text3"
          testID="assign-in-order"
        >
          {startsInOrderLine(who)}
        </Text>

        {error ? (
          <Text
            fontFamily="$body"
            fontSize={13}
            color="$error"
            testID="assign-error"
          >
            {error}
          </Text>
        ) : null}

        <Btn
          variant="filled"
          tone="trainer"
          disabled={!canAssign}
          onPress={() => void form.handleSubmit(submit)()}
          testID="assign-submit"
        >
          {submitting ? "Assigning…" : "Assign programme"}
        </Btn>
      </View>
    </BottomSheet>
  );
}

function ToggleRow({
  label,
  value,
  onValueChange,
  testID,
}: {
  label: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
  testID?: string;
}) {
  return (
    <View
      flexDirection="row"
      alignItems="center"
      justifyContent="space-between"
      gap={12}
    >
      <Text flex={1} fontFamily="$body" fontSize={14} color="$text2">
        {label}
      </Text>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ true: SWITCH_ON }}
        testID={testID}
      />
    </View>
  );
}
