import { View } from "@tamagui/core";
import { useRouter } from "expo-router";
import { useMemo } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { unreadThreadCount } from "@/domain/services/chat.service";
import { TabBar } from "@/ui/components/foundation/TabBar";
import { useChatThreads } from "@/ui/hooks/useChat";
import {
  COACH_TAB_HREFS,
  coachTabsWithUnread,
  isCoachTabId,
  type CoachTabId,
} from "@/ui/navigation/coachTabs";
import { tabBarBottomGap } from "@/ui/navigation/tabBarGeometry";

/**
 * <CoachStackTabBar> — PER-185 (canvas C3b, C3.xb): the coach tab bar on a
 * screen that is a stack route outside the tabs (the client screen).
 *
 * The client screen stays a stack route, so every way in (Today, Clients,
 * Messages, Calendar, notifications and deep links to `/clients/[id]`) keeps
 * working. It draws the same bar as the tab layout: same tabs and icons, the
 * Messages unread badge, Clients lit. A tap goes back to that tab with
 * `dismissTo`, which pops the stack down to the tabs (or, opened from a deep
 * link with nothing beneath, replaces the screen with the tab).
 *
 * Pinned to the bottom of its parent, floating clear of the home indicator
 * like the tab layout's bar (`tabBarBottomGap`).
 */
export function CoachStackTabBar({
  active = "clients",
}: {
  /** The lit tab. The client screens belong to Clients. */
  active?: CoachTabId;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { threads } = useChatThreads();
  const unread = unreadThreadCount(threads);
  const tabs = useMemo(() => coachTabsWithUnread(unread), [unread]);

  const onChange = (id: string) => {
    if (!isCoachTabId(id)) return;
    router.dismissTo(COACH_TAB_HREFS[id]);
  };

  return (
    <View
      position="absolute"
      left={0}
      right={0}
      bottom={0}
      paddingBottom={tabBarBottomGap(insets.bottom)}
      pointerEvents="box-none"
      testID="coach-stack-tab-bar"
    >
      <TabBar
        tabs={tabs}
        active={active}
        mode="coach"
        onChange={onChange}
        testID="nav-tab-bar"
      />
    </View>
  );
}
