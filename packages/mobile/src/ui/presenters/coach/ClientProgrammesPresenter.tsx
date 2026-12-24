import { useState, type ReactNode } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { Btn } from "@/ui/components/foundation";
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

/**
 * C3.1b Programmes on iPhone (PER-140), filling PER-151's `programmes` slot:
 * every programme from this coach as a dropdown listing its workouts in
 * programme order with Next (no weekdays or start dates), then the single
 * workouts. PER-191: each workout reads "6 exercises · ~50 min" then its
 * status in the canvas colour (green Done, gold "Done · record", violet
 * Next), with no days or times. Every workout has "Start session" (the coach runs it and logs
 * the client's sets, C3.1d). "+ Assign" opens the Assign programme sheet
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
  /** PER-190: swap a single workout for another (the swap sheet). */
  onSwap?: (assignment: CoachClientAssignment) => void;
  onRetry: () => void;
  /**
   * PER-214 (K3b): the Next session hero, drawn first. With it showing, the
   * programmes start folded, as the canvas draws them.
   */
  hero?: ReactNode;
  /**
   * PER-191: this round's programme slots whose completing session (last 7
   * days) set a record, as `slotKey`s.
   */
  recordSlots?: ReadonlySet<string>;
};

const STATUS_COLOR: Record<WorkoutStatus["tone"], string> = {
  done: "$success",
  record: "$gold",
  next: "$accentTrainer",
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
          color="$accentTrainer"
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
  onStart,
  onSwap,
  testID,
}: {
  name: string;
  meta: string;
  status: WorkoutStatus | null;
  onStart: () => void;
  onSwap?: () => void;
  testID: string;
}) {
  const t = useT();
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={10}
      paddingVertical={10}
      borderTopWidth={1}
      borderColor="$border"
      testID={testID}
    >
      <View flex={1} minWidth={0}>
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={14}
          color="$text"
          numberOfLines={1}
        >
          {name}
        </Text>
        {meta || status ? (
          <Text
            fontFamily="$body"
            fontSize={11.5}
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
            color="$accentTrainer"
          >
            {t("coachTools:programme.swap")}
          </Text>
        </Pressable>
      ) : null}
      <Btn
        variant="soft"
        tone="trainer"
        size="sm"
        onPress={onStart}
        testID={`${testID}-start`}
      >
        {t("coachTools:programme.startSession")}
      </Btn>
    </View>
  );
}

function ProgrammeBlock({
  programme,
  initiallyOpen,
  onStartSession,
  recordSlots,
}: {
  programme: ClientProgramme;
  initiallyOpen: boolean;
  onStartSession: (workoutId: string) => void;
  recordSlots?: ReadonlySet<string>;
}) {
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
            <IconChevronR size={14} color="#8A8A98" />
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
              onStart={() => onStartSession(w.workoutId)}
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
                color="$accentTrainer"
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
              initiallyOpen={i === 0 && !hero}
              onStartSession={onStartSession}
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
