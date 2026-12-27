import { HeaderIconButton } from "@/ui/components/foundation";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { Text, View } from "@tamagui/core";
import { useCallback } from "react";
import { RefreshControl, ScrollView } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { Notification } from "@/domain/models/notification";
import type { NotificationGroup } from "@/application/notifications/grouping";
import { TextAction } from "@/ui/components/composite/Flat";
import { Section } from "@/ui/components/composite/Section";
import { SwipeToRemove } from "@/ui/components/composite/SwipeToRemove";
import { IconCheck } from "@/ui/components/icons";
import { NotificationRowPresenter } from "@/ui/components/notifications/NotificationRow";
import { usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";

/**
 * <NotificationsListPresenter> — pure presenter for the notifications list.
 * Grouped date sections + rows in a single FlashList, pull-to-refresh,
 * cursor pagination, empty state, mark-all-read, swipe to remove, clear all.
 *
 * FlashList (spec-12.5): the earlier 2026-06-07 "keep FlatList" note deferred
 * the swap to M11 — 12.5 IS that slot. The list is paginated (onEndReached) and
 * routinely exceeds 20 rows, so it qualifies under the >=20-row rule. Section
 * headers and rows are heterogeneous, so `getItemType` keeps FlashList's
 * recycling pools separate.
 *
 * Spec: specs/09-notifications-social/design.md § NotificationsListPresenter
 *       requirements.md STORY-002
 */

export type NotificationsListProps = {
  groups: NotificationGroup[];
  unreadCount: number;
  /** True while a refresh / first load is in flight (drives RefreshControl). */
  isRefreshing: boolean;
  /** True before the first cache read resolves (shows nothing vs. empty). */
  isLoading: boolean;
  error: Error | null;
  onTap: (notification: Notification) => void;
  onMarkAllRead: () => void;
  onRemove: (notification: Notification) => void;
  onClearAll: () => void;
  onRefresh: () => void;
  onLoadMore: () => void;
  onBack: () => void;
  /** Injected clock for deterministic relative-time rendering in tests. */
  now?: number;
};

type ListItem =
  | { kind: "section"; label: NotificationGroup["label"] }
  | { kind: "row"; notification: Notification };

const SECTION_TITLE = {
  Today: "account:notices.section.today",
  Yesterday: "account:notices.section.yesterday",
  "This Week": "account:notices.section.week",
  Older: "account:notices.section.older",
} as const satisfies Record<NotificationGroup["label"], string>;

/** Flatten grouped notifications into a single FlatList data array. */
export function flattenGroups(groups: NotificationGroup[]): ListItem[] {
  const items: ListItem[] = [];
  for (const group of groups) {
    items.push({ kind: "section", label: group.label });
    for (const notification of group.notifications) {
      items.push({ kind: "row", notification });
    }
  }
  return items;
}

function keyExtractor(item: ListItem): string {
  return item.kind === "section"
    ? `section:${item.label}`
    : `row:${item.notification.id}`;
}

export function NotificationsListPresenter({
  groups,
  unreadCount,
  isRefreshing,
  isLoading,
  error,
  onTap,
  onMarkAllRead,
  onRemove,
  onClearAll,
  onRefresh,
  onLoadMore,
  onBack,
  now,
}: NotificationsListProps) {
  const t = useT();
  const { color } = usePalette();
  const insets = useSafeAreaInsets();
  const data = flattenGroups(groups);

  const renderItem = useCallback(
    ({ item }: { item: ListItem }) =>
      item.kind === "section" ? (
        <View paddingHorizontal={16} paddingTop={16} paddingBottom={4}>
          <Section eyebrow={t(SECTION_TITLE[item.label])} />
        </View>
      ) : (
        // Keyed: a recycled row must not start out half open.
        <SwipeToRemove
          key={item.notification.id}
          testID={`notification-swipe-${item.notification.id}`}
          label={t("account:notices.remove")}
          accessibilityLabel={t("account:notices.removeRow")}
          onRemove={() => onRemove(item.notification)}
        >
          <NotificationRowPresenter
            notification={item.notification}
            onPress={onTap}
            now={now}
          />
        </SwipeToRemove>
      ),
    [onTap, onRemove, now, t],
  );

  return (
    <ScreenShell
      template="pushed"
      title={t("notifications")}
      onBack={onBack}
      action={
        data.length > 0 ? (
          <View flexDirection="row" alignItems="center">
            {unreadCount > 0 ? (
              <HeaderIconButton
                icon={IconCheck}
                onPress={onMarkAllRead}
                label={t("account:notices.markAllRead")}
              />
            ) : null}
            <TextAction onPress={onClearAll} testID="notifications-clear-all">
              {t("account:notices.clearAll")}
            </TextAction>
          </View>
        ) : undefined
      }
    >
      <View paddingHorizontal={16} paddingTop={12}>
        <Section
          eyebrow={t("account:notices.unread", { number: unreadCount })}
        />
      </View>
      {data.length === 0 ? (
        // Empty state: FlashList v2 won't honour `flexGrow` in
        // contentContainerStyle, so it can't centre an empty child. Fall back
        // to a ScrollView (flexGrow:1) to keep the centred empty state AND
        // pull-to-refresh, matching the legacy FlatList layout.
        <ScrollView
          testID="notifications-list"
          contentContainerStyle={{ flexGrow: 1 }}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={onRefresh}
              tintColor={color.$text3}
            />
          }
        >
          {isLoading ? null : (
            <View
              flex={1}
              alignItems="center"
              justifyContent="center"
              paddingHorizontal={32}
              gap={8}
              testID="notifications-empty"
            >
              <Text
                fontFamily="$display"
                fontWeight="700"
                fontSize={18}
                color="$text"
              >
                {t("account:notices.empty")}
              </Text>
              <Text
                fontFamily="$body"
                fontSize={14}
                color="$text2"
                textAlign="center"
              >
                {error
                  ? t("account:notices.refreshFailed")
                  : t("account:notices.emptyBody")}
              </Text>
            </View>
          )}
        </ScrollView>
      ) : (
        <FlashList
          testID="notifications-list"
          data={data}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          getItemType={(item) => item.kind}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={onRefresh}
              tintColor={color.$text3}
            />
          }
          onEndReached={onLoadMore}
          onEndReachedThreshold={0.5}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        />
      )}
    </ScreenShell>
  );
}
