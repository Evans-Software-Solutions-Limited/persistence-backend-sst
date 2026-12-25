import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { notSharedLine } from "@/domain/models/coachSharing";
import type { HabitsTabView } from "@/domain/services/coachClientHabits.service";
import { IconPlus } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * PER-189: the coach's iPhone client Habits tab (C3.5d), inside the client
 * like every other tab. Each habit with its last 14 days as squares and
 * "12/14", the strip ("21/28 This week", "12 d Best streak"), then "Edit
 * habits" and "Add habit". Both open the client's habit setup screen
 * (18-habit-setup), where a habit is added by switching it on, and show in
 * every state but loading (Not shared, refused, failed too). Pure: the
 * container reads and routes.
 */

export type ClientHabitsState =
  | { kind: "loading" }
  | { kind: "error"; onRetry: () => void }
  /** The client doesn't share Habits and steps with this coach (PER-212). */
  | { kind: "notShared" }
  /** Any other refusal: Habits switched off, or coaching ended. */
  | { kind: "refused" }
  | { kind: "ready"; view: HabitsTabView };

export type ClientHabitsTabProps = {
  clientFirst: string;
  state: ClientHabitsState;
  onEditHabits: () => void;
  onAddHabit: () => void;
};

function Line(p: { text: string; testID: string }) {
  return (
    <Text
      fontFamily="$body"
      fontSize={13}
      lineHeight={18}
      color="$text3"
      paddingVertical={12}
      testID={p.testID}
    >
      {p.text}
    </Text>
  );
}

function HabitRow(p: { row: HabitsTabView["rows"][number] }) {
  const { color, pick } = usePalette();
  const r = p.row;
  return (
    <View
      paddingVertical={10}
      borderBottomWidth={1}
      borderBottomColor="$border"
      testID={`habit-row-${r.goalId}`}
    >
      <View flexDirection="row" marginBottom={6}>
        <Text
          flex={1}
          fontFamily="$body"
          fontWeight="600"
          fontSize={14}
          color="$text"
          numberOfLines={1}
        >
          {r.title}
        </Text>
        <Text
          fontFamily="$mono"
          fontSize={12}
          color="$text"
          testID={`habit-count-${r.goalId}`}
        >
          {r.count}
        </Text>
      </View>
      <View
        flexDirection="row"
        gap={3}
        accessible
        accessibilityRole="image"
        accessibilityLabel={r.label}
      >
        {r.squares.map((done, i) => (
          <View
            key={i}
            width={20}
            height={20}
            borderRadius={4}
            backgroundColor={
              done ? "$success" : pick(color.$surface2, color.$surface3)
            }
            outlineStyle="solid"
            outlineWidth={1}
            outlineColor={done ? "$successEdge" : "transparent"}
            outlineOffset={-1}
            testID={`habit-day-${r.goalId}-${i}-${done ? "done" : "missed"}`}
          />
        ))}
      </View>
    </View>
  );
}

function Strip(p: { view: HabitsTabView }) {
  const t = useT();
  const cell = (
    value: number,
    unit: string,
    label: string,
    gold: boolean,
    first: boolean,
    testID: string,
  ) => (
    <View
      flex={1}
      gap={3}
      paddingLeft={first ? 0 : 14}
      borderLeftWidth={first ? 0 : 1}
      borderLeftColor="$hairline"
      testID={testID}
    >
      <Text>
        <Text
          fontFamily="$mono"
          fontWeight="700"
          fontSize={16}
          lineHeight={24}
          letterSpacing={-0.5}
          color={gold ? "$goldBright" : "$text"}
        >
          {String(value)}
        </Text>
        <Text fontFamily="$mono" fontWeight="500" fontSize={12} color="$text3">
          {/* The canvas sets the unit 2pt off the number: a hair space. */}
          {` ${unit}`}
        </Text>
      </Text>
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={10}
        lineHeight={12}
        letterSpacing={1.6}
        textTransform="uppercase"
        color="$text3"
      >
        {label}
      </Text>
    </View>
  );
  return (
    <View
      flexDirection="row"
      marginTop={12}
      paddingVertical={12}
      borderTopWidth={1}
      borderBottomWidth={1}
      borderColor="$border2"
      testID="habits-strip"
    >
      {cell(
        p.view.thisWeek.done,
        `/${p.view.thisWeek.of}`,
        t("coach:adherence.thisWeek"),
        false,
        true,
        "habits-this-week",
      )}
      {cell(
        p.view.bestStreak,
        "d",
        t("coach:habits.bestStreak"),
        true,
        false,
        "habits-best-streak",
      )}
    </View>
  );
}

function Actions(p: { onEdit: () => void; onAdd: () => void }) {
  const { color } = usePalette();
  const t = useT();
  return (
    <View flexDirection="row" gap={8} marginTop={12} testID="habits-actions">
      <Pressable
        onPress={p.onEdit}
        accessibilityRole="button"
        testID="habits-edit"
        style={{ flex: 1 }}
      >
        <View
          height={44}
          borderRadius={14}
          borderWidth={1}
          borderColor="$border3"
          alignItems="center"
          justifyContent="center"
        >
          <Text fontFamily="$body" fontWeight="600" fontSize={14} color="$text">
            {t("coach:habits.edit")}
          </Text>
        </View>
      </Pressable>
      <Pressable
        onPress={p.onAdd}
        accessibilityRole="button"
        testID="habits-add"
        style={{ flex: 1 }}
      >
        <View
          height={44}
          borderRadius={14}
          backgroundColor="$accentTrainer"
          outlineStyle="solid"
          outlineWidth={1}
          outlineColor="$accentTrainerEdge"
          outlineOffset={-1}
          flexDirection="row"
          alignItems="center"
          justifyContent="center"
          gap={8}
        >
          <IconPlus size={16} color={color.$accentTrainerInk} />
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={14}
            color="$accentTrainerInk"
          >
            {t("coach:habits.add")}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

export function ClientHabitsTabPresenter(p: ClientHabitsTabProps) {
  const t = useT();
  const s = p.state;
  // The habit setup screen stays reachable whatever the read says: Not
  // shared, a refusal or a failed read only hide the client's days, and the
  // setup routes check the coach's relationship, not sharing.
  const actions = <Actions onEdit={p.onEditHabits} onAdd={p.onAddHabit} />;
  return (
    <View paddingHorizontal={20} paddingTop={8} testID="client-habits-tab">
      {s.kind === "loading" ? (
        <Line text={t("coach:habits.loading")} testID="habits-loading" />
      ) : s.kind === "notShared" ? (
        <>
          <Line
            text={notSharedLine(p.clientFirst)}
            testID="habits-not-shared"
          />
          {actions}
        </>
      ) : s.kind === "refused" ? (
        <>
          <Line
            text={t("coach:habits.denied", { name: p.clientFirst })}
            testID="habits-refused"
          />
          {actions}
        </>
      ) : s.kind === "error" ? (
        <>
          <View
            flexDirection="row"
            alignItems="center"
            gap={8}
            paddingVertical={12}
            testID="habits-error"
          >
            <Text flex={1} fontFamily="$body" fontSize={13} color="$text3">
              {t("coach:habits.failed")}
            </Text>
            <Pressable
              onPress={s.onRetry}
              accessibilityRole="button"
              hitSlop={12}
              testID="habits-error-retry"
            >
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={12.5}
                color="$accentTrainerText"
              >
                {t("retry")}
              </Text>
            </Pressable>
          </View>
          {actions}
        </>
      ) : s.view.rows.length === 0 ? (
        <>
          <Line
            text={t("coach:habits.none", { name: p.clientFirst })}
            testID="habits-empty"
          />
          {actions}
        </>
      ) : (
        <>
          {s.view.rows.map((r) => (
            <HabitRow key={r.goalId} row={r} />
          ))}
          <Strip view={s.view} />
          {actions}
        </>
      )}
    </View>
  );
}
