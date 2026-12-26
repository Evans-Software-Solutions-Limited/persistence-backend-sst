import { Text, View } from "@tamagui/core";
import type { Ref } from "react";
import { Pressable, type HostInstance } from "react-native";
import { fitWord } from "@/shared/utils/fitWord";
import { HEADER_MAX_FONT_SCALE } from "@/ui/components/foundation/HeaderBar";
import type { TabBarMode } from "@/ui/components/foundation/TabBar";
import {
  IconBook,
  IconChevronL,
  IconDumbbell,
  IconPlus,
} from "@/ui/components/icons";
import { PLogoDrawLoader } from "@/ui/components/PLogoDrawLoader";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";
import { QuickActionsRow } from "./QuickActionsRow";

export type QuickWorkouts = {
  /** "failed": nothing on the phone, and it couldn't be loaded. */
  state: "loading" | "failed" | "none" | "list";
  rows: readonly {
    id: string;
    title: string;
    subtitle: string;
    onPress: () => void;
  }[];
  /** Null when their plan's limit is reached. */
  onCreate: (() => void) | null;
  onRetry: () => void;
  onSeeAll: () => void;
  onBack: () => void;
};

function Message({ children }: { children: string }) {
  return (
    <Text fontFamily="$body" fontSize={13} lineHeight={19} color="$text3">
      {children}
    </Text>
  );
}

/**
 * The saved workouts inside the quick actions panel (PER-242, Brad's phone
 * feedback of 24 Dec 2026). A tap on one starts it.
 */
export function QuickWorkoutsPresenter({
  state,
  rows,
  onCreate,
  onRetry,
  onSeeAll,
  onBack,
  mode,
  titleRef,
}: QuickWorkouts & { mode: TabBarMode; titleRef: Ref<HostInstance> }) {
  const t = useT();
  const { color } = usePalette();
  const title = t("train:workout.list.mine");
  return (
    <>
      <View flexDirection="row" alignItems="center" gap={6} marginBottom={6}>
        <Pressable
          testID="quick-workouts-back"
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel={t("back")}
          hitSlop={{ top: 8, bottom: 8, left: 12, right: 6 }}
          style={{ marginLeft: -6 }}
        >
          <View
            width={32}
            height={32}
            alignItems="center"
            justifyContent="center"
          >
            <IconChevronL size={24} color={color.$text} />
          </View>
        </Pressable>
        <Text
          ref={titleRef as never}
          flexShrink={1}
          fontFamily="$display"
          fontWeight="700"
          fontSize={22}
          lineHeight={28}
          letterSpacing={-0.5}
          color="$text"
          accessibilityRole="header"
          // As page headers do, so "Workouts" stays whole beside the arrow.
          maxFontSizeMultiplier={HEADER_MAX_FONT_SCALE}
          testID="quick-workouts-title"
          {...fitWord(title)}
        >
          {title}
        </Text>
      </View>
      {state === "loading" ? (
        <View
          alignItems="center"
          paddingVertical={20}
          testID="quick-workouts-loading"
        >
          <PLogoDrawLoader
            size={56}
            containerPadding={0}
            accessibilityLabel={t("train:workout.list.loading")}
          />
        </View>
      ) : null}
      {state === "failed" ? (
        <View gap={4} paddingVertical={8} testID="quick-workouts-failed">
          <Message>{t("train:workout.list.failed")}</Message>
          <Pressable
            testID="quick-workouts-retry"
            onPress={onRetry}
            accessibilityRole="button"
          >
            <View minHeight={44} justifyContent="center">
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={14}
                color="$primaryText"
              >
                {t("tryAgain")}
              </Text>
            </View>
          </Pressable>
        </View>
      ) : null}
      {state === "none" ? (
        <View paddingVertical={8} testID="quick-workouts-none">
          <Message>{t("train:workout.list.noneTitle")}</Message>
        </View>
      ) : null}
      {rows.map((row, i) => (
        <QuickActionsRow
          key={row.id}
          mode={mode}
          first={i === 0}
          row={{
            ...row,
            id: `start-${row.id}`,
            icon: IconDumbbell,
            startLabel: t("train:workout.start", { name: row.title }),
          }}
        />
      ))}
      {state === "none" && onCreate ? (
        <QuickActionsRow
          mode={mode}
          first={false}
          row={{
            id: "create-workout",
            icon: IconPlus,
            title: t("train:workout.list.createLabel"),
            onPress: onCreate,
          }}
        />
      ) : null}
      <QuickActionsRow
        mode={mode}
        first={false}
        row={{
          id: "all-workouts",
          icon: IconBook,
          title: t("train:quickActions.seeAllInLibrary"),
          onPress: onSeeAll,
        }}
      />
    </>
  );
}
