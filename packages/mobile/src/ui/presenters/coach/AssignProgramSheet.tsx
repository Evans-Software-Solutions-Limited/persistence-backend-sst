import { t, translator } from "@persistence/i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Switch } from "react-native";
import { Text, View } from "@tamagui/core";
import { useForm } from "react-hook-form";
import { BottomSheet } from "@/ui/components/foundation/BottomSheet";
import { Btn } from "@/ui/components/foundation/Btn";
import { useAvatarTones } from "@/ui/components/foundation/avatarTones";
import { useToneColours } from "@/ui/components/foundation/tones";
import { SearchBar } from "@/ui/components/composite/SearchBar";
import { IconCheck } from "@/ui/components/icons";
import { Chip } from "@/ui/presenters/coachNotifications/kit";
import { useAssignProgramSheet } from "@/state/assign-program-sheet";
import { useUserMode } from "@/state/user-mode";
import { useGetTrainerClients } from "@/ui/hooks/useGetTrainerClients";
import { useGetPrograms } from "@/ui/hooks/useGetPrograms";
import {
  useProgramAssignActions,
  type ProgramAssignOutcome,
} from "@/ui/hooks/useProgramAssignActions";
import type { TrainerClient } from "@/domain/models/trainerClient";
import type { ProgramSummary } from "@/domain/models/program";
import { firstName } from "@/domain/services/coachClientProfiles.service";
import { avatarToneIndex } from "@/domain/services/chat.service";
import {
  ME,
  assignButtonLabel,
  assignClientLine,
  assignFilterCounts,
  assignProgramAccepts,
  assignProgramResolver,
  assignSummary,
  filterAssignClients,
  scopeAssignTargets,
  startsInOrderLine,
  type AssignClientFilter,
  type AssignProgramValues,
} from "@/ui/forms/assignProgramForms";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/** C2d row line for an assignment waiting in the offline queue. */
/** The English of a waiting row, for tests. */
export const WAITING_LINE = translator("en")("coachTools:assign.waiting");

/**
 * <AssignProgramSheet> — root-mounted coach assign flow (specs/19-programs
 * STORY-003 + T-19.3.5, canvas C2d). Driven by `useAssignProgramSheet`,
 * which opens it in one of two modes:
 *  - **program-anchored** (`openSheet(programId)`, Programs editor): the
 *    programme is fixed. PER-196 (C2d): the coach ticks **several** people at
 *    once, "Me" first, then their ACTIVE clients, with search and filter
 *    chips, and the button names them ("Assign to you and Tom").
 *  - **client-anchored** (`openForClient(clientId)`, Client Detail): client
 *    fixed → pick a PROGRAMME.
 *
 * PER-140 (Brad, 29 Nov): there's no start date. Every assignment runs in
 * programme order with Next (`sequence` mode, PER-112). C2d's "Starts" row
 * and its "Ending soon" chip are left out for the same reason (no dates on
 * assigned programme work, Brad 3 Dec). The two visibility toggles stay. The
 * form is react-hook-form + TypeBox.
 *
 * PER-196: each person is its own assignment through the existing
 * single-assign routes (`useProgramAssignActions`), so the server checks
 * every client against the coach's active relationships. A partial result is
 * shown per person: assigned, waiting to send (queued offline with its own
 * Idempotency-Key) or refused with the reason. Only the refused stay ticked,
 * ready to try again. Mounted at root (feedback_sheets_mount_at_root) so it
 * overlays the tab bar.
 */

/** Map an assign failure code to friendly copy. Exported for unit testing. */
export function assignErrorCopy(
  programCode: string | undefined,
  forMe = false,
): string {
  switch (programCode) {
    case "already_assigned":
      return forMe
        ? t("coachTools:assign.error.haveIt")
        : t("coachTools:assign.error.clientHasIt");
    case "PROGRAM_EMPTY":
      return t("coachTools:assign.error.empty");
    case "not_your_client":
      return t("coachTools:assign.error.notYourClient");
    case "not_found":
      return t("coachTools:assign.error.gone");
    case "planning_not_available":
      return t("coachTools:assign.error.needsCoach");
    case "coach_subscription_required":
      return t("coachTools:assign.error.needsPlan");
    default:
      return t("coachTools:assign.error.other");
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

/** A selectable programme row (client-anchored mode). */
function PickerRow({
  title,
  subtitle,
  selected,
  onPress,
  testID,
}: {
  title: string;
  subtitle?: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const tones = useToneColours();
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
        borderColor={selected ? "$accentTrainerLine" : "$border"}
        backgroundColor={selected ? "$accentTrainerDim" : "$surface2"}
      >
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
        {selected ? <IconCheck size={16} color={tones.trainer.text} /> : null}
      </View>
    </Pressable>
  );
}

type LineTone = "muted" | "success" | "error";

/**
 * A C2d check row: avatar, name (+ "You" pill for Me), one line, and a
 * square tick box — cyan for Me, violet for a client.
 */
function CheckRow({
  me = false,
  id,
  name,
  initials,
  line,
  lineTone,
  checked,
  locked,
  onPress,
}: {
  me?: boolean;
  id: string;
  name: string;
  initials: string;
  line: string;
  lineTone: LineTone;
  checked: boolean;
  /** Assigned or waiting to send: shown ticked, can't be ticked again. */
  locked: boolean;
  onPress: () => void;
}) {
  const { color } = usePalette();
  const t = useT();
  const tone = useAvatarTones()[avatarToneIndex(id)]!;
  const on = checked || locked;
  return (
    <Pressable
      onPress={onPress}
      disabled={locked}
      accessibilityRole="checkbox"
      accessibilityLabel={me ? t("coachTools:assign.me") : name}
      accessibilityHint={line}
      accessibilityState={{ checked: on, disabled: locked }}
      testID={`assign-client-${id}`}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        paddingVertical={12}
        borderBottomWidth={1}
        borderColor="$border"
        opacity={locked ? 0.6 : 1}
      >
        <View
          width={40}
          height={40}
          borderRadius={9999}
          alignItems="center"
          justifyContent="center"
          borderWidth={me ? 2 : 0}
          borderColor="$primaryLine"
          backgroundColor={me ? "$primaryDim" : tone.bg}
        >
          <Text
            fontFamily="$body"
            fontWeight="700"
            fontSize={13}
            color={me ? "$primaryBright" : tone.fg}
          >
            {initials}
          </Text>
        </View>
        <View flex={1} minWidth={0} gap={2}>
          <View flexDirection="row" alignItems="center" gap={4}>
            <Text
              fontFamily="$body"
              fontWeight="500"
              fontSize={15}
              lineHeight={20}
              color="$text"
              numberOfLines={1}
              flexShrink={1}
            >
              {name}
            </Text>
            {me ? (
              <View
                height={20}
                paddingHorizontal={8}
                borderRadius={9999}
                justifyContent="center"
                backgroundColor="$primaryDim"
              >
                <Text
                  fontFamily="$body"
                  fontWeight="600"
                  fontSize={11}
                  color="$primaryBright"
                >
                  {t("coachTools:assign.you")}
                </Text>
              </View>
            ) : null}
          </View>
          <Text
            fontFamily="$body"
            fontSize={12}
            lineHeight={16}
            color={
              lineTone === "error"
                ? "$errorText"
                : lineTone === "success"
                  ? "$successText"
                  : "$text3"
            }
            testID={`assign-line-${id}`}
          >
            {line}
          </Text>
        </View>
        <View
          width={24}
          height={24}
          borderRadius={7}
          alignItems="center"
          justifyContent="center"
          borderWidth={on ? 0 : 1.5}
          borderColor="$controlLine"
          backgroundColor={
            on ? (me ? "$primary" : "$accentTrainer") : "transparent"
          }
          outlineStyle="solid"
          outlineWidth={1}
          outlineColor={
            on ? (me ? "$primaryEdge" : "$accentTrainerEdge") : "transparent"
          }
          outlineOffset={-1}
        >
          {on ? (
            <IconCheck
              size={16}
              color={me ? color.$primaryInk : color.$accentTrainerInk}
            />
          ) : null}
        </View>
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
    targets: clientId ? [clientId] : [],
    programId: programId ?? "",
    showInPlan: true,
    showInLibrary: true,
  };
}

/** A row's line: its result after a run, else waiting, else who they are. */
function rowLine(
  base: string,
  outcome: ProgramAssignOutcome | undefined,
  waiting: boolean,
  forMe: boolean,
): { line: string; tone: LineTone; locked: boolean } {
  if (outcome?.kind === "assigned") {
    return {
      line: t("coachTools:assign.assigned"),
      tone: "success",
      locked: true,
    };
  }
  if (outcome?.kind === "queued" || waiting) {
    return {
      line: t("coachTools:assign.waiting"),
      tone: "muted",
      locked: true,
    };
  }
  if (outcome?.kind === "failed") {
    return {
      line: assignErrorCopy(outcome.programCode, forMe),
      tone: "error",
      locked: false,
    };
  }
  return { line: base, tone: "muted", locked: false };
}

export function AssignProgramSheet() {
  const t = useT();
  const daysAWeek = (p: ProgramSummary) =>
    t("coachTools:programmes.daysAWeek", { count: p.daysPerWeek });
  const open = useAssignProgramSheet((s) => s.open);
  const anchoredProgramId = useAssignProgramSheet((s) => s.programId);
  const anchoredClientId = useAssignProgramSheet((s) => s.clientId);
  const onAssigned = useAssignProgramSheet((s) => s.onAssigned);
  const closeSheet = useAssignProgramSheet((s) => s.closeSheet);

  const { assignMany, pendingTargets } = useProgramAssignActions();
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

  // client-anchored ⇒ pick a programme; otherwise ⇒ pick Me and/or clients.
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
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<AssignClientFilter>("all");
  const [outcomes, setOutcomes] = useState<
    Record<string, ProgramAssignOutcome>
  >({});
  const [waiting, setWaiting] = useState<Set<string>>(() => new Set());

  // Bumped on every open and close, so a run that returns after the sheet
  // closed (or reopened for something else) can tell it is stale.
  const session = useRef(0);

  // Start each open from its anchor; clear everything on close.
  useEffect(() => {
    session.current += 1;
    reset(defaults(anchoredProgramId, anchoredClientId));
    setQuery("");
    setFilter("all");
    setOutcomes({});
  }, [open, anchoredProgramId, anchoredClientId, reset]);

  // Who this programme is still waiting to be sent to (offline queue). Kept
  // apart from the reset above: the signed-in user resolves after the sheet
  // opens, and that must not wipe what the coach has ticked.
  useEffect(() => {
    setWaiting(
      open && anchoredProgramId
        ? pendingTargets(anchoredProgramId)
        : new Set<string>(),
    );
  }, [open, anchoredProgramId, pendingTargets]);

  const submitting = form.formState.isSubmitting;
  const canAssign = assignProgramAccepts(values) && !submitting;
  const ran = Object.keys(outcomes).length > 0;
  // After a run with nothing left to try again, the button just closes.
  const finished = ran && values.targets.length === 0;

  const clientById = useMemo(
    () => new Map(activeClients.map((c) => [c.id, c])),
    [activeClients],
  );
  const nameOf = useCallback(
    (id: string) => {
      const c = clientById.get(id);
      return c ? firstName(c.name) : t("coachTools:assign.yourClient");
    },
    [clientById, t],
  );

  const programmeName = programmes.find(
    (p) => p.id === anchoredProgramId,
  )?.name;
  const title =
    !clientAnchored && programmeName
      ? t("coachTools:assign.titleNamed", { name: programmeName })
      : t("coachTools:assign.title");

  const counts = assignFilterCounts(activeClients);
  const shownClients = filterAssignClients(activeClients, query, filter);
  const onlyTarget = values.targets.length === 1 ? values.targets[0]! : null;
  const onlyClient = onlyTarget ? clientById.get(onlyTarget) : undefined;
  const whoLine =
    onlyTarget === ME ? ME : onlyClient ? firstName(onlyClient.name) : null;

  const toggle = useCallback(
    (target: string) => {
      const current = form.getValues("targets");
      setValue(
        "targets",
        current.includes(target)
          ? current.filter((id) => id !== target)
          : [...current, target],
        { shouldValidate: true },
      );
    },
    [form, setValue],
  );

  const pickProgramme = useCallback(
    (programId: string) => {
      // A different programme is a new session: a run still going for the
      // old one must not write its result under this one.
      if (form.getValues("programId") !== programId) session.current += 1;
      setValue("programId", programId, { shouldValidate: true });
      // A new programme for the fixed client starts a fresh attempt.
      if (anchoredClientId) {
        setValue("targets", [anchoredClientId], { shouldValidate: true });
        setOutcomes({});
      }
    },
    [form, setValue, anchoredClientId],
  );

  const submit = useCallback(
    async (v: AssignProgramValues) => {
      // Scope: only the coach's own ACTIVE clients (and Me). Anyone ticked
      // who isn't active any more is refused here, never sent. The server
      // checks each one again.
      const scoped = clientAnchored
        ? { send: v.targets, refused: [] }
        : scopeAssignTargets(v.targets, (id) => clientById.has(id));
      const refused: ProgramAssignOutcome[] = scoped.refused.map((target) => ({
        target,
        kind: "failed",
        programCode: "not_your_client",
      }));
      const send = scoped.send;
      const runSession = session.current;
      const results = await assignMany({
        programId: v.programId,
        targets: send,
        showInPlan: v.showInPlan,
        showInLibrary: v.showInLibrary,
      });
      const all = [...refused, ...results];
      // The sheet closed (or opened for something else) while this ran: its
      // opener may still refresh, but nothing is written into the sheet.
      if (session.current !== runSession) {
        if (all.some((r) => r.kind === "assigned")) onAssigned?.();
        return;
      }
      if (all.length > 0 && all.every((r) => r.kind === "assigned")) {
        onAssigned?.();
        closeSheet();
        return;
      }
      if (all.some((r) => r.kind === "assigned")) onAssigned?.();
      setOutcomes((prev) => {
        const next = { ...prev };
        for (const r of all) next[r.target] = r;
        return next;
      });
      // Only the server's refusals stay ticked, ready to try again. Anyone
      // kept back for not being an active client has no row to untick, so
      // they're unticked here; the summary still names them.
      setValue(
        "targets",
        results.filter((r) => r.kind === "failed").map((r) => r.target),
      );
      if (!clientAnchored) setWaiting(pendingTargets(v.programId));
    },
    [
      assignMany,
      clientAnchored,
      clientById,
      closeSheet,
      onAssigned,
      pendingTargets,
      setValue,
    ],
  );

  const summary = ran ? assignSummary(Object.values(outcomes), nameOf) : "";
  const anchoredOutcome = anchoredClientId
    ? outcomes[anchoredClientId]
    : undefined;
  const anchoredError =
    anchoredOutcome?.kind === "failed"
      ? assignErrorCopy(anchoredOutcome.programCode)
      : null;

  const buttonLabel = submitting
    ? t("coachTools:common.assigning")
    : finished
      ? t("done")
      : clientAnchored
        ? t("coachTools:assign.title")
        : assignButtonLabel(values.targets, nameOf);

  return (
    <BottomSheet
      visible={open}
      onClose={closeSheet}
      title={title}
      accent="trainer"
      height="tall"
      footer={
        <View gap={10}>
          {summary ? (
            <Text
              fontFamily="$body"
              fontSize={13}
              lineHeight={18}
              color="$text2"
              testID="assign-summary"
            >
              {summary}
            </Text>
          ) : null}
          <Btn
            variant="filled"
            tone="trainer"
            size="lg"
            full
            disabled={finished ? false : !canAssign}
            onPress={() =>
              finished ? closeSheet() : void form.handleSubmit(submit)()
            }
            testID="assign-submit"
          >
            {buttonLabel}
          </Btn>
        </View>
      }
    >
      <View gap={16} testID="assign-program-sheet">
        {clientAnchored ? (
          <View gap={8}>
            <SectionLabel>{t("coachTools:programme.title")}</SectionLabel>
            {programmes.length === 0 ? (
              <Text fontFamily="$body" fontSize={13} color="$text3">
                {t("coachTools:assign.noProgrammes")}
              </Text>
            ) : (
              programmes.map((p: ProgramSummary) => (
                <PickerRow
                  key={p.id}
                  title={p.name}
                  subtitle={
                    p.durationWeeks !== null
                      ? t("coachTools:assign.weeksDays", {
                          number: p.durationWeeks,
                          days: daysAWeek(p),
                        })
                      : t("coachTools:assign.ongoingDays", {
                          days: daysAWeek(p),
                        })
                  }
                  selected={p.id === values.programId}
                  onPress={() => pickProgramme(p.id)}
                  testID={`assign-program-${p.id}`}
                />
              ))
            )}
          </View>
        ) : (
          <View gap={4}>
            <Text
              fontFamily="$body"
              fontSize={13}
              lineHeight={18}
              color="$text3"
            >
              {t("coachTools:assign.pickWho")}
            </Text>
            <View marginTop={8} marginBottom={2}>
              <SearchBar
                placeholder={t("coachTools:assign.search", {
                  number: counts.all,
                })}
                value={query}
                onChangeText={setQuery}
                testID="assign-search"
              />
            </View>
            <View flexDirection="row" gap={8} marginVertical={4}>
              <Chip
                label={t("coachTools:assign.all")}
                count={counts.all}
                on={filter === "all"}
                onPress={() => setFilter("all")}
                testID="assign-filter-all"
              />
              <Chip
                label={t("coachTools:assign.noProgramme")}
                count={counts.noProgramme}
                on={filter === "noProgramme"}
                onPress={() => setFilter("noProgramme")}
                testID="assign-filter-noProgramme"
              />
            </View>
            {/* C2d: "Me" always first, in cyan; clients follow. */}
            {(() => {
              const r = rowLine(
                t("coachTools:assign.ownTraining"),
                outcomes[ME],
                waiting.has(ME),
                true,
              );
              return (
                <CheckRow
                  me
                  id={ME}
                  name={t("coachTools:assign.me")}
                  initials={t("coachTools:assign.meInitials")}
                  line={r.line}
                  lineTone={r.tone}
                  locked={r.locked}
                  checked={values.targets.includes(ME)}
                  onPress={() => toggle(ME)}
                />
              );
            })()}
            {activeClients.length === 0 ? (
              <Text
                fontFamily="$body"
                fontSize={13}
                color="$text3"
                paddingVertical={12}
              >
                {t("coachTools:assign.noClients")}
              </Text>
            ) : shownClients.length === 0 ? (
              <Text
                fontFamily="$body"
                fontSize={13}
                color="$text3"
                paddingVertical={12}
                testID="assign-no-match"
              >
                {t("coachTools:assign.noMatch")}
              </Text>
            ) : (
              shownClients.map((c: TrainerClient) => {
                const r = rowLine(
                  assignClientLine(c),
                  outcomes[c.id],
                  waiting.has(c.id),
                  false,
                );
                return (
                  <CheckRow
                    key={c.id}
                    id={c.id}
                    name={c.name}
                    initials={c.initials}
                    line={r.line}
                    lineTone={r.tone}
                    locked={r.locked}
                    checked={values.targets.includes(c.id)}
                    onPress={() => toggle(c.id)}
                  />
                );
              })
            )}
          </View>
        )}

        {/* Visibility toggles. */}
        <ToggleRow
          label={t("coachTools:assign.showInPlan")}
          value={values.showInPlan}
          onValueChange={(v) => setValue("showInPlan", v)}
          testID="assign-toggle-plan"
        />
        <ToggleRow
          label={t("coachTools:assign.showInLibrary")}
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
          {startsInOrderLine(whoLine)}
        </Text>

        {anchoredError ? (
          <Text
            fontFamily="$body"
            fontSize={13}
            color="$errorText"
            testID="assign-error"
          >
            {anchoredError}
          </Text>
        ) : null}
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
  const tones = useToneColours();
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
        trackColor={{ true: tones.trainer.base }}
        testID={testID}
      />
    </View>
  );
}
