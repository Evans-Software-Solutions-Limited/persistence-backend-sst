import { VersionPill } from "./clientWorkoutParts";
import { useState, type ReactNode } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { Btn, Pill } from "@/ui/components/foundation";
import { IconChevronR } from "@/ui/components/icons";
import type { CoachClientAssignment } from "@/domain/ports/api.port";
import {
  assignedLine,
  singleWorkoutMeta,
  workoutMeta,
  workoutStatus,
  type ClientProgramme,
  type WorkoutStatus,
} from "@/domain/services/coachClientProgrammes.service";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * C3.1b Programmes on iPhone (PER-140), filling PER-151's `programmes` slot:
 * every programme from this coach as a dropdown listing its workouts in
 * programme order with Next (no weekdays or start dates), then the single
 * workouts. PER-262 (C14a): every workout is a row that opens to change it,
 * reading "6 exercises · Next", with "Sam's version" when the client has their
 * own. "Start session" (the coach runs it and logs the client's sets, C3.1d)
 * is on the Next hero; a programme without the hero, and a single workout,
 * keep it on the row. "+ Assign" opens the Assign programme sheet
 * (no start date) or the Assign workout sheet with the client picked.
 */

export type ClientProgrammesPresenterProps = {
  status: "loading" | "error" | "ready";
  programmes: ClientProgramme[];
  singles: CoachClientAssignment[];
  /** The live programme's line while the order can't be read. */
  fallbackLine: string;
  onAssignProgramme: () => void;
  onAssignWorkout: () => void;
  onStartSession: (workoutId: string) => void;
  /** PER-262: open a workout to change it. */
  onOpenWorkout: (workout: { workoutId: string; name: string }) => void;
  /** "Sam's version". */
  versionLabel: string;
  /** The hero's programme: its rows leave Start session to the hero. */
  heroAssignmentId?: string | null;
  /** PER-190: swap a single workout for another (the swap sheet). */
  onSwap?: (assignment: CoachClientAssignment) => void;
  onRetry: () => void;
  /**
   * PER-214 (K3b): the Next session hero, drawn first.
   */
  hero?: ReactNode;
  /**
   * PER-191: this round's programme slots whose completing session (last 7
   * days) set a record, as `slotKey`s.
   */
  recordSlots?: ReadonlySet<string>;
};

const STATUS_COLOR: Record<WorkoutStatus["tone"], string> = {
  plain: "$text3",
  record: "$goldText",
  next: "$accentTrainerText",
};

function SectionHead({
  title,
  onAssign,
  assignLabel,
  testID,
}: {
  title: string;
  onAssign: () => void;
  assignLabel: string;
  testID: string;
}) {
  const t = useT();
  return (
    <View flexDirection="row" alignItems="center" gap={8}>
      <Text
        flex={1}
        fontFamily="$body"
        fontWeight="600"
        fontSize={15}
        color="$text"
        accessibilityRole="header"
      >
        {title}
      </Text>
      <Pressable
        onPress={onAssign}
        accessibilityRole="button"
        accessibilityLabel={assignLabel}
        hitSlop={12}
        testID={testID}
      >
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={13}
          color="$accentTrainerText"
        >
          {t("coachTools:programme.assignLink")}
        </Text>
      </Pressable>
    </View>
  );
}

function WorkoutRow({
  name,
  meta,
  status,
  versionLabel,
  onOpen,
  onStart,
  onSwap,
  testID,
}: {
  name: string;
  meta: string;
  status: WorkoutStatus | null;
  versionLabel: string | null;
  onOpen: () => void;
  onStart?: () => void;
  onSwap?: () => void;
  testID: string;
}) {
  const { color } = usePalette();
  const t = useT();
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={10}
      borderTopWidth={1}
      borderColor="$border"
      testID={testID}
    >
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={[
          name,
          versionLabel,
          [meta, status?.text].filter(Boolean).join(" · "),
        ]
          .filter(Boolean)
          .join(", ")}
        style={{
          flex: 1,
          minWidth: 0,
          minHeight: 56,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingVertical: 8,
        }}
        testID={`${testID}-open`}
      >
        <View flex={1} minWidth={0} gap={2}>
          <View flexDirection="row" flexWrap="wrap" alignItems="center" gap={8}>
            <Text
              fontFamily="$body"
              fontWeight="500"
              fontSize={15}
              lineHeight={20}
              color="$text"
              flexShrink={1}
            >
              {name}
            </Text>
            {versionLabel ? (
              <VersionPill testID={`${testID}-version`}>
                {versionLabel}
              </VersionPill>
            ) : null}
          </View>
          {meta || status ? (
            <Text
              fontFamily="$body"
              fontSize={12}
              lineHeight={16}
              color="$text3"
              testID={`${testID}-meta`}
            >
              {meta}
              {meta && status ? " · " : ""}
              {status ? (
                <Text
                  color={STATUS_COLOR[status.tone]}
                  testID={`${testID}-status`}
                >
                  {status.text}
                </Text>
              ) : null}
            </Text>
          ) : null}
        </View>
        {onStart ? null : <IconChevronR size={16} color={color.$text3} />}
      </Pressable>
      {onSwap ? (
        <Pressable
          onPress={onSwap}
          accessibilityRole="button"
          accessibilityLabel={t("coachTools:programme.swapName", { name })}
          hitSlop={12}
          testID={`${testID}-swap`}
        >
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={13}
            color="$accentTrainerText"
          >
            {t("coachTools:programme.swap")}
          </Text>
        </Pressable>
      ) : null}
      {onStart ? (
        <Btn
          variant="soft"
          tone="trainer"
          size="sm"
          onPress={onStart}
          testID={`${testID}-start`}
        >
          {t("coachTools:programme.startSession")}
        </Btn>
      ) : null}
    </View>
  );
}

function ProgrammeBlock({
  programme,
  initiallyOpen,
  versionLabel,
  onOpenWorkout,
  onStartSession,
  recordSlots,
}: {
  programme: ClientProgramme;
  initiallyOpen: boolean;
  versionLabel: string;
  onOpenWorkout: ClientProgrammesPresenterProps["onOpenWorkout"];
  /** Left out where the hero starts this programme's Next. */
  onStartSession?: (workoutId: string) => void;
  recordSlots?: ReadonlySet<string>;
}) {
  const { color } = usePalette();
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <View testID={`client-programme-${programme.assignmentId}`}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${programme.name}, ${programme.line}`}
        testID={`client-programme-${programme.assignmentId}-toggle`}
      >
        <View
          flexDirection="row"
          alignItems="center"
          gap={10}
          paddingVertical={10}
        >
          <View flex={1} minWidth={0}>
            <Text
              fontFamily="$display"
              fontWeight="700"
              fontSize={15}
              color="$text"
              numberOfLines={1}
            >
              {programme.name}
            </Text>
            <Text fontFamily="$body" fontSize={12} color="$text3">
              {programme.line}
            </Text>
          </View>
          <View style={{ transform: [{ rotate: open ? "90deg" : "0deg" }] }}>
            <IconChevronR size={14} color={color.$text3} />
          </View>
        </View>
      </Pressable>
      {open
        ? programme.workouts.map((w) => (
            <WorkoutRow
              key={w.key}
              name={w.name}
              meta={workoutMeta(w)}
              status={workoutStatus(w, recordSlots)}
              versionLabel={w.ownVersion ? versionLabel : null}
              onOpen={() => onOpenWorkout(w)}
              onStart={
                onStartSession ? () => onStartSession(w.workoutId) : undefined
              }
              testID={`client-programme-workout-${w.key}`}
            />
          ))
        : null}
    </View>
  );
}

export function ClientProgrammesPresenter({
  status,
  programmes,
  singles,
  fallbackLine,
  onAssignProgramme,
  onAssignWorkout,
  onStartSession,
  onOpenWorkout,
  versionLabel,
  heroAssignmentId = null,
  onSwap,
  onRetry,
  hero,
  recordSlots,
}: ClientProgrammesPresenterProps) {
  const t = useT();
  return (
    <View gap={16} testID="client-programmes">
      {hero ?? null}
      <View gap={4}>
        <SectionHead
          title={t("coachTools:library.programmes")}
          onAssign={onAssignProgramme}
          assignLabel={t("coachTools:programme.assignOne")}
          testID="client-programmes-assign"
        />
        {status === "ready" ? (
          <Text
            fontFamily="$body"
            fontSize={12}
            color="$text3"
            testID="client-programmes-count"
          >
            {assignedLine(programmes.length, singles.length)}
          </Text>
        ) : null}
        {status === "loading" ? (
          <Text fontFamily="$body" fontSize={13} color="$text3">
            {t("coachTools:programme.loading")}
          </Text>
        ) : status === "error" ? (
          <View gap={4} testID="client-programmes-error">
            <Text fontFamily="$body" fontSize={13} color="$text2">
              {fallbackLine}
            </Text>
            <Text fontFamily="$body" fontSize={12} color="$text3">
              {t("coachTools:programme.orderError")}
            </Text>
            <Pressable
              onPress={onRetry}
              accessibilityRole="button"
              hitSlop={12}
              testID="client-programmes-retry"
            >
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={13}
                color="$accentTrainerText"
              >
                {t("tryAgain")}
              </Text>
            </Pressable>
          </View>
        ) : programmes.length === 0 ? (
          <Text
            fontFamily="$body"
            fontSize={13}
            color="$text2"
            testID="client-programmes-empty"
          >
            {t("coachTools:programme.noneForClient")}
          </Text>
        ) : (
          programmes.map((p, i) => (
            <ProgrammeBlock
              key={p.assignmentId}
              programme={p}
              initiallyOpen={i === 0}
              versionLabel={versionLabel}
              onOpenWorkout={onOpenWorkout}
              onStartSession={
                hero && p.assignmentId === heroAssignmentId
                  ? undefined
                  : onStartSession
              }
              recordSlots={recordSlots}
            />
          ))
        )}
      </View>

      <View gap={4} testID="client-single-workouts">
        <SectionHead
          title={t("coachTools:programme.singles")}
          onAssign={onAssignWorkout}
          assignLabel={t("coachTools:programme.assignSingle")}
          testID="client-single-workouts-assign"
        />
        {singles.length === 0 ? (
          <Text fontFamily="$body" fontSize={13} color="$text3">
            {t("coachTools:programme.noSingles")}
          </Text>
        ) : (
          singles.map((a) => (
            <WorkoutRow
              key={a.assignmentId}
              name={a.name ?? t("coachTools:programme.workout")}
              meta={singleWorkoutMeta(a)}
              status={null}
              versionLabel={null}
              onOpen={() =>
                onOpenWorkout({
                  workoutId: a.workoutId,
                  name: a.name ?? t("coachTools:programme.workout"),
                })
              }
              onStart={() => onStartSession(a.workoutId)}
              onSwap={onSwap ? () => onSwap(a) : undefined}
              testID={`client-single-${a.assignmentId}`}
            />
          ))
        )}
      </View>
    </View>
  );
}
