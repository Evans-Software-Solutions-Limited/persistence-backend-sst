import { Text, View } from "@tamagui/core";
import { Pressable, ScrollView } from "react-native";
import type { TabBarIcon, TabBarMode } from "@/ui/components/foundation/TabBar";
import { IconChevronR, IconSwap } from "@/ui/components/icons";
import { color } from "@/ui/theme";

export type QuickActionRow = {
  id: string;
  icon: TabBarIcon;
  title: string;
  subtitle?: string;
  isNew?: boolean;
  /** Can't be used right now (a start action while a workout runs). */
  disabled?: boolean;
  /** Absent on a placeholder: a dashed row that does nothing. */
  onPress?: () => void;
};

export type QuickActionsRunning = {
  eyebrow: string;
  title: string;
  /** The clock, in the mono font, before `detail`. */
  elapsed: string;
  detail: string;
  button: string;
  note?: string;
  onOpen: () => void;
};

const TONE = {
  athlete: {
    accent: color.$primary,
    ink: color.$primaryInk,
    tile: "rgba(34,211,238,0.10)",
  },
  coach: {
    accent: color.$accentTrainer,
    ink: "#1E1236",
    tile: "rgba(167,139,250,0.14)",
  },
} as const;

function Row({
  row,
  mode,
  first,
}: {
  row: QuickActionRow;
  mode: TabBarMode;
  first: boolean;
}) {
  const tone = TONE[mode];
  const placeholder = !row.onPress;
  const Icon = row.icon;
  const body = (
    <View
      flexDirection="row"
      alignItems="center"
      gap={12}
      minHeight={52}
      paddingVertical={10}
      borderTopWidth={first ? 0 : 1}
      borderTopColor="$border"
      opacity={row.disabled ? 0.4 : 1}
    >
      <View
        width={36}
        height={36}
        borderRadius={10}
        alignItems="center"
        justifyContent="center"
        backgroundColor={placeholder ? "transparent" : tone.tile}
        borderWidth={placeholder ? 1 : 0}
        borderStyle="dashed"
        borderColor="rgba(255,255,255,0.22)"
      >
        <Icon
          size={20}
          color={placeholder ? color.$text3 : tone.accent}
          strokeWidth={1.75}
        />
      </View>
      <View flex={1} gap={2}>
        <View flexDirection="row" alignItems="center" gap={6}>
          <Text
            flexShrink={1}
            fontFamily="$body"
            fontWeight="600"
            fontSize={14}
            lineHeight={18}
            color={placeholder ? "$text2" : "$text"}
          >
            {row.title}
          </Text>
          {row.isNew ? (
            <View
              backgroundColor="$primary"
              borderRadius={4}
              paddingVertical={3}
              paddingHorizontal={5}
            >
              <Text
                fontFamily="$mono"
                fontWeight="700"
                fontSize={9}
                lineHeight={9}
                letterSpacing={0.8}
                color="$primaryInk"
                allowFontScaling={false}
              >
                NEW
              </Text>
            </View>
          ) : null}
        </View>
        {row.subtitle ? (
          <Text fontFamily="$body" fontSize={12} lineHeight={17} color="$text3">
            {row.subtitle}
          </Text>
        ) : null}
      </View>
      {placeholder ? null : <IconChevronR size={16} color={color.$text3} />}
    </View>
  );
  const label = [row.title, row.isNew ? "New" : null, row.subtitle]
    .filter(Boolean)
    .join(", ");
  if (placeholder) {
    return (
      <View
        accessible
        accessibilityLabel={label}
        testID={`quick-action-${row.id}`}
      >
        {body}
      </View>
    );
  }
  return (
    <Pressable
      testID={`quick-action-${row.id}`}
      onPress={row.onPress}
      disabled={row.disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: row.disabled === true }}
    >
      {body}
    </Pressable>
  );
}

function RunningBlock({
  running,
  mode,
}: {
  running: QuickActionsRunning;
  mode: TabBarMode;
}) {
  const tone = TONE[mode];
  return (
    <View
      alignItems="center"
      gap={4}
      paddingTop={6}
      paddingBottom={14}
      marginBottom={4}
      borderBottomWidth={1}
      borderBottomColor="rgba(255,255,255,0.08)"
    >
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={10.5}
        lineHeight={14}
        letterSpacing={1.7}
        textTransform="uppercase"
        color={tone.accent}
      >
        {running.eyebrow}
      </Text>
      <Text
        fontFamily="$display"
        fontWeight="700"
        fontSize={20}
        lineHeight={26}
        letterSpacing={-0.4}
        color="$text"
        textAlign="center"
        testID="quick-actions-running-title"
      >
        {running.title}
      </Text>
      <Text
        fontFamily="$body"
        fontSize={12}
        lineHeight={17}
        color="$text3"
        textAlign="center"
        testID="quick-actions-running-detail"
      >
        <Text fontFamily="$mono" fontSize={12} color="$text3">
          {running.elapsed}
        </Text>
        {` · ${running.detail}`}
      </Text>
      <Pressable
        testID="quick-actions-open-running"
        onPress={running.onOpen}
        accessibilityRole="button"
        style={{ alignSelf: "stretch", marginTop: 8 }}
      >
        <View
          minHeight={46}
          paddingVertical={8}
          borderRadius={14}
          alignItems="center"
          justifyContent="center"
          backgroundColor={tone.accent}
        >
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={15}
            color={tone.ink}
          >
            {running.button}
          </Text>
        </View>
      </Pressable>
      {running.note ? (
        <Text
          marginTop={6}
          fontFamily="$body"
          fontSize={12}
          lineHeight={17}
          color="$text3"
          textAlign="center"
        >
          {running.note}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * <QuickActionsPanelPresenter>: the one-list panel P opens (PER-242, canvas
 * FA7/FA8 for athletes, FC6/FC7 for coaches). With a workout running, a
 * centred block to reopen it sits above the same list.
 */
export function QuickActionsPanelPresenter({
  mode,
  running,
  rows,
  maxHeight,
  onAthleteMode,
}: {
  mode: TabBarMode;
  running: QuickActionsRunning | null;
  rows: readonly QuickActionRow[];
  /** The room between the status bar and P; the list scrolls past it. */
  maxHeight: number;
  /** Coach only: the header's switch back to athlete mode. */
  onAthleteMode?: () => void;
}) {
  return (
    <View
      testID="quick-actions-panel"
      accessibilityLabel={
        mode === "coach" ? "Coach quick actions" : "Quick actions"
      }
      maxHeight={maxHeight}
      backgroundColor="$surface"
      borderWidth={1}
      borderColor="$border2"
      borderRadius={24}
      style={{
        shadowColor: "#000",
        shadowOpacity: 0.5,
        shadowRadius: 24,
        shadowOffset: { width: 0, height: -12 },
      }}
    >
      <ScrollView
        bounces={false}
        contentContainerStyle={{
          paddingTop: 18,
          paddingHorizontal: 18,
          paddingBottom: 14,
          gap: 4,
        }}
      >
        <View
          flexDirection="row"
          alignItems="center"
          justifyContent="space-between"
          gap={10}
          marginBottom={6}
        >
          <Text
            flexShrink={1}
            fontFamily="$display"
            fontWeight="700"
            fontSize={22}
            lineHeight={28}
            letterSpacing={-0.5}
            color="$text"
            accessibilityRole="header"
          >
            Quick actions
          </Text>
          {onAthleteMode ? (
            <Pressable
              testID="quick-actions-athlete-mode"
              onPress={onAthleteMode}
              accessibilityRole="button"
              accessibilityLabel="Athlete mode"
              hitSlop={6}
            >
              <View
                flexDirection="row"
                alignItems="center"
                gap={6}
                minHeight={34}
                paddingHorizontal={12}
                borderRadius={17}
                borderWidth={1}
                borderColor="rgba(34,211,238,0.5)"
                backgroundColor="$primaryDim"
              >
                <IconSwap size={16} color={color.$primary} />
                <Text
                  fontFamily="$body"
                  fontWeight="600"
                  fontSize={12.5}
                  color="$primary"
                >
                  Athlete mode
                </Text>
              </View>
            </Pressable>
          ) : null}
        </View>
        {running ? <RunningBlock running={running} mode={mode} /> : null}
        {rows.map((row, i) => (
          <Row key={row.id} row={row} mode={mode} first={i === 0 && !running} />
        ))}
      </ScrollView>
    </View>
  );
}
