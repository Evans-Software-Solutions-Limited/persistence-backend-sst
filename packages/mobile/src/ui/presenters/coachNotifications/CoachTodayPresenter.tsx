import type { ReactNode } from "react";
import { Pressable, RefreshControl, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { ErrorState, PLogoDrawLoader } from "@/ui/components";
import {
  useFlatHairline,
  InitialsDisc,
  RowIcon,
  StatStrip,
  TextAction,
} from "@/ui/components/composite/Flat";
import { IconCalendar } from "@/ui/components/icons";
import type {
  StripCell,
  TodayFilterId,
} from "@/domain/services/coachNotifications.service";
import type { TodaySessionView } from "@/domain/services/coachTodaySessions.service";
import { Chip, NoteLine } from "./kit";
import { TodayDate, TodayShell } from "./TodayTabs";
import { useT } from "@/ui/hooks/useT";

/**
 * <CoachTodayPresenter> — the coach's Today on iPhone (canvas C2b,
 * PER-131 part 2): the header with its icons, the per-area strip, filter
 * chips, and one queue of what needs the coach with one action per row. Five rows show; the rest fold into "+N more".
 *
 * PER-247 (canvas C1, C4, C5): a hairline strip and flat queue rows with a
 * grey eyebrow and the action as violet text. Today's booked sessions come
 * first, amber until the client accepts. Adherence stays per area (Training x/y, Calories x/y), never one blended cell
 * (Brad, 3 Dec).
 *
 * Header (PER-242, canvas FC1): the app header with Queue | Calendar as its
 * tabs. Search and Invite left it; both are on the Clients tab.
 *
 * Pure. Top safe-area inset is owned by the tab route.
 */

export type TodayRowVM = {
  eventId: string;
  name: string;
  initials: string;
  label: string;
  facts: string;
  time: string;
  unread: boolean;
  actionLabel: string;
  /** Tapping the person opens them (a client or an invited profile). */
  canOpenPerson: boolean;
};

export type CoachTodayPresenterProps = {
  dateLabel: string;
  cells: StripCell[];
  filters: { id: TodayFilterId; label: string; count: number }[];
  filter: TodayFilterId;
  /** Today's bookings, above the queue. */
  sessions: TodaySessionView[];
  rows: TodayRowVM[];
  /** "+2 more · a record and a programme ending", or null. */
  moreLabel: string | null;
  /** Offline line, or null. */
  notice: string | null;
  isLoading: boolean;
  /** Nothing cached and the read failed. */
  loadError: string | null;
  isRefreshing: boolean;
  onRefresh(): void;
  onFilter(id: TodayFilterId): void;
  onShowMore(): void;
  /** Opens the session in Calendar. */
  onOpenSession(id: string): void;
  /** The row's own action: open it, or message who hasn't accepted. */
  onSessionAction(id: string): void;
  /** PER-195 (C4b): the Calendar tab. */
  onShowCalendar(): void;
  onOpenPerson(eventId: string): void;
  onAction(eventId: string): void;
};

/** Canvas C1 `.qrow`: who, what and the facts; time over the action. */
function QueueRow(p: {
  leading: ReactNode;
  eyebrow: string;
  eyebrowColor?: "$accentTrainerText" | "$emberText";
  title: string;
  bold?: boolean;
  detail: string;
  time: string;
  actionLabel: string;
  first: boolean;
  /** Tapping the row itself, where that goes anywhere. */
  open: { label: string; onPress(): void } | null;
  onAction(): void;
  /** Names the row's parts: `coach-today-<part>-<id>`. */
  id: string;
}) {
  const hairline = useFlatHairline();
  const body = (
    <View flexDirection="row" alignItems="flex-start" gap={12} flex={1}>
      {p.leading}
      <View flex={1} minWidth={0}>
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={9.5}
          lineHeight={14}
          letterSpacing={1.7}
          textTransform="uppercase"
          color={p.eyebrowColor ?? "$text3"}
          numberOfLines={1}
          testID={`coach-today-label-${p.id}`}
        >
          {p.eyebrow}
        </Text>
        <Text
          fontFamily="$display"
          fontWeight={p.bold ? "700" : "600"}
          fontSize={14}
          lineHeight={20}
          color="$text"
          numberOfLines={1}
        >
          {p.title}
        </Text>
        {p.detail ? (
          <Text
            fontFamily="$body"
            fontSize={12}
            lineHeight={17}
            color="$text3"
            numberOfLines={1}
          >
            {p.detail}
          </Text>
        ) : null}
      </View>
    </View>
  );
  return (
    <View
      flexDirection="row"
      alignItems="flex-start"
      gap={12}
      paddingVertical={12}
      borderTopWidth={p.first ? 0 : 1}
      style={{ borderTopColor: hairline }}
      testID={`coach-today-row-${p.id}`}
    >
      {p.open ? (
        <Pressable
          onPress={p.open.onPress}
          accessibilityRole="button"
          accessibilityLabel={p.open.label}
          style={{ flex: 1 }}
          testID={`coach-today-person-${p.id}`}
        >
          {body}
        </Pressable>
      ) : (
        body
      )}
      <View alignItems="flex-end" gap={4}>
        <Text fontFamily="$mono" fontSize={11} lineHeight={14} color="$text3">
          {p.time}
        </Text>
        <TextAction
          tone="trainer"
          onPress={p.onAction}
          accessibilityLabel={`${p.actionLabel}: ${p.title}, ${p.eyebrow}`}
          testID={`coach-today-action-${p.id}`}
        >
          {p.actionLabel}
        </TextAction>
      </View>
    </View>
  );
}

export function CoachTodayPresenter(p: CoachTodayPresenterProps) {
  const t = useT();
  let body: ReactNode;
  if (p.isLoading) {
    body = (
      <View
        paddingVertical={60}
        alignItems="center"
        testID="coach-today-loader"
      >
        <PLogoDrawLoader />
      </View>
    );
  } else if (p.loadError) {
    body = (
      <View paddingTop={24} testID="coach-today-error">
        <ErrorState message={p.loadError} onRetry={p.onRefresh} />
      </View>
    );
  } else {
    body = (
      <>
        <View marginTop={10}>
          <StatStrip
            cells={p.cells.map((c) => ({ ...c, unit: c.of }))}
            testID="coach-today-strip"
            cellTestID="coach-today-cell"
          />
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginTop: 8 }}
          contentContainerStyle={{ gap: 8 }}
        >
          {p.filters.map((f) => (
            <Chip
              key={f.id}
              label={f.label}
              count={f.count}
              on={p.filter === f.id}
              onPress={() => p.onFilter(f.id)}
              testID={`coach-today-chip-${f.id}`}
            />
          ))}
        </ScrollView>
        {p.rows.length + p.sessions.length === 0 ? (
          <View
            paddingVertical={36}
            alignItems="center"
            gap={4}
            testID="coach-today-empty"
          >
            <Text
              fontFamily="$display"
              fontWeight="700"
              fontSize={16}
              color="$text"
              testID="coach-today-empty-title"
            >
              {t("coach:today.allClear")}
            </Text>
            <Text fontFamily="$body" fontSize={12.5} color="$text3">
              {t("coach:today.nothingNeeds")}
            </Text>
          </View>
        ) : (
          <View marginTop={4} testID="coach-today-queue">
            {p.sessions.map((s, i) => {
              const eyebrow = `${s.state} · ${s.at}`;
              return (
                <QueueRow
                  key={`session-${s.id}`}
                  id={`session-${s.id}`}
                  leading={
                    <RowIcon
                      icon={IconCalendar}
                      tone={s.confirmed ? "trainer" : "ember"}
                    />
                  }
                  eyebrow={eyebrow}
                  eyebrowColor={
                    s.confirmed ? "$accentTrainerText" : "$emberText"
                  }
                  title={s.title}
                  detail={s.detail}
                  time={s.time}
                  actionLabel={s.action.label}
                  first={i === 0}
                  open={{
                    label: `${s.title}: ${eyebrow}. ${s.detail}`,
                    onPress: () => p.onOpenSession(s.id),
                  }}
                  onAction={() => p.onSessionAction(s.id)}
                />
              );
            })}
            {p.rows.map((r, i) => (
              <QueueRow
                key={r.eventId}
                id={r.eventId}
                leading={<InitialsDisc initials={r.initials} />}
                eyebrow={r.label}
                title={r.name}
                bold={r.unread}
                detail={r.facts}
                time={r.time}
                actionLabel={r.actionLabel}
                first={i === 0 && p.sessions.length === 0}
                open={
                  r.canOpenPerson
                    ? {
                        label: `${r.name}: ${r.label}${r.unread ? t("coach:today.rowNew") : ""}`,
                        onPress: () => p.onOpenPerson(r.eventId),
                      }
                    : null
                }
                onAction={() => p.onAction(r.eventId)}
              />
            ))}
          </View>
        )}
        {p.moreLabel ? (
          <Pressable
            onPress={p.onShowMore}
            accessibilityRole="button"
            testID="coach-today-more"
          >
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={13}
              lineHeight={18}
              color="$accentTrainerText"
              paddingTop={12}
              paddingBottom={14}
            >
              {p.moreLabel}
            </Text>
          </Pressable>
        ) : null}
      </>
    );
  }

  return (
    <TodayShell
      active="queue"
      onSelect={(view) => {
        if (view === "calendar") p.onShowCalendar();
      }}
      testID="coach-today"
    >
      <ScrollView
        testID="coach-today-scroll"
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 12,
          paddingBottom: 140,
        }}
        refreshControl={
          <RefreshControl refreshing={p.isRefreshing} onRefresh={p.onRefresh} />
        }
      >
        <TodayDate label={p.dateLabel} />
        {p.notice ? (
          <NoteLine text={p.notice} testID="coach-today-notice" />
        ) : null}
        {body}
      </ScrollView>
    </TodayShell>
  );
}
