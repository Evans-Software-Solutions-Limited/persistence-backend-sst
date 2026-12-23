import type { ReactNode } from "react";
import { Text } from "@tamagui/core";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { useT } from "@/ui/hooks/useT";

/**
 * The coach Today tab's two pages share one layout: the app header with
 * Queue | Calendar as its tabs (PER-195, canvas C4b; PER-242, canvas FC1)
 * and the date eyebrow at the top of the page.
 */

export type TodayView = "queue" | "calendar";

const TABS: readonly { id: TodayView; testID: string }[] = [
  { id: "queue", testID: "today-tabs-queue" },
  { id: "calendar", testID: "today-tabs-calendar" },
];

/** The tab route clears the status bar: its sync banners sit above this. */
export function TodayShell(p: {
  active: TodayView;
  /** Also called when the open tab is tapped again. */
  onSelect(view: TodayView): void;
  children: ReactNode;
  testID?: string;
}) {
  const t = useT();
  return (
    <ScreenShell
      template="tab"
      topInset={false}
      testID={p.testID}
      tabs={{
        tabs: TABS.map((tab) => ({
          ...tab,
          label: t(`coach:today.${tab.id}`),
        })),
        value: p.active,
        onChange: (id) => p.onSelect(id === "calendar" ? "calendar" : "queue"),
        accessibilityLabel: t("coach:today.sections"),
        testID: "today-tabs",
      }}
    >
      {p.children}
    </ScreenShell>
  );
}

/** "TUE 28 OCT". */
export function TodayDate(p: { label: string }) {
  return (
    <Text
      fontFamily="$body"
      fontWeight="600"
      fontSize={11}
      lineHeight={14}
      letterSpacing={2.6}
      textTransform="uppercase"
      color="$text3"
      numberOfLines={1}
      testID="today-tabs-date"
    >
      {p.label}
    </Text>
  );
}
