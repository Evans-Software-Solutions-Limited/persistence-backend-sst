import type { ReactNode } from "react";
import { Pressable, RefreshControl, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { ErrorState, PLogoDrawLoader } from "@/ui/components";
import {
  FLAT_HAIRLINE,
  FlatRow,
  InitialsDisc,
  RowIcon,
  StatStrip,
  TextAction,
} from "@/ui/components/composite/Flat";
import { IconCalendar, IconVideo } from "@/ui/components/icons";
import type {
  NextSession,
  StripCell,
  TodayFilterId,
} from "@/domain/services/coachNotifications.service";
import { Chip, NoteLine } from "./kit";
import { TodayDate, TodayShell } from "./TodayTabs";

/**
 * <CoachTodayPresenter> — the coach's Today on iPhone (canvas C2b,
 * PER-131 part 2): the header with its icons, the per-area strip, today's
 * next booking, filter chips, and one queue of what needs the coach with one
 * action per row. Five rows show; the rest fold into "+N more".
 *
 * PER-247 (canvas C1): a hairline strip, a Next row with an icon, and flat
 * queue rows with a grey eyebrow and the action as violet text. Adherence
 * stays per area (Training x/y, Calories x/y), never one blended cell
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
  next: NextSession | null;
  filters: { id: TodayFilterId; label: string; count: number }[];
  filter: TodayFilterId;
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
  /** PER-186: the Next row opens today's schedule. */
  onOpenNext?: () => void;
  /** PER-195 (C4b): the Calendar tab. */
  onShowCalendar(): void;
  onOpenPerson(eventId: string): void;
  onAction(eventId: string): void;
};

/** Canvas C1 `.qrow`: who, what and the facts; time over the action. */
function Row(p: {
  row: TodayRowVM;
  first: boolean;
  onOpenPerson(): void;
  onAction(): void;
}) {
  const { row } = p;
  const person = (
    <View flexDirection="row" alignItems="flex-start" gap={12} flex={1}>
      <InitialsDisc initials={row.initials} />
      <View flex={1} minWidth={0}>
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={9.5}
          lineHeight={14}
          letterSpacing={1.7}
          textTransform="uppercase"
          color="$text3"
          numberOfLines={1}
          testID={`coach-today-label-${row.eventId}`}
        >
          {row.label}
        </Text>
        <Text
          fontFamily="$display"
          fontWeight={row.unread ? "700" : "600"}
          fontSize={14}
          lineHeight={20}
          color="$text"
          numberOfLines={1}
        >
          {row.name}
        </Text>
        {row.facts ? (
          <Text
            fontFamily="$body"
            fontSize={12}
            lineHeight={17}
            color="$text3"
            numberOfLines={1}
          >
            {row.facts}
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
      style={{ borderTopColor: FLAT_HAIRLINE }}
      testID={`coach-today-row-${row.eventId}`}
    >
      {row.canOpenPerson ? (
        <Pressable
          onPress={p.onOpenPerson}
          accessibilityRole="button"
          accessibilityLabel={`${row.name}: ${row.label}${row.unread ? ", new" : ""}`}
          style={{ flex: 1 }}
          testID={`coach-today-person-${row.eventId}`}
        >
          {person}
        </Pressable>
      ) : (
        person
      )}
      <View alignItems="flex-end" gap={4}>
        <Text fontFamily="$mono" fontSize={11} lineHeight={14} color="$text3">
          {row.time}
        </Text>
        <TextAction
          tone="trainer"
          onPress={p.onAction}
          accessibilityLabel={`${row.actionLabel}: ${row.name}, ${row.label}`}
          testID={`coach-today-action-${row.eventId}`}
        >
          {row.actionLabel}
        </TextAction>
      </View>
    </View>
  );
}

/** Canvas C1: "Next 12:30 · Priya Shah" over what it is. */
function NextRow(p: { next: NextSession; onPress?: () => void }) {
  const { next } = p;
  return (
    <FlatRow
      first
      leading={
        <RowIcon icon={next.video ? IconVideo : IconCalendar} tone="trainer" />
      }
      title={`Next ${next.time} · ${next.title}`}
      titleNode={
        <>
          <Text color="$accentTrainer">{`Next ${next.time}`}</Text>
          {` · ${next.title}`}
        </>
      }
      detail={next.kind}
      onPress={p.onPress}
      accessibilityLabel={`Next ${next.time}, ${next.title}, ${next.kind}`}
      testID="coach-today-next"
    />
  );
}

export function CoachTodayPresenter(p: CoachTodayPresenterProps) {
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
        {p.next ? <NextRow next={p.next} onPress={p.onOpenNext} /> : null}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginTop: p.next ? 2 : 14 }}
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
        {p.rows.length === 0 ? (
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
              All clear
            </Text>
            <Text fontFamily="$body" fontSize={12.5} color="$text3">
              Nothing needs you right now.
            </Text>
          </View>
        ) : (
          <View marginTop={4} testID="coach-today-queue">
            {p.rows.map((r, i) => (
              <Row
                key={r.eventId}
                row={r}
                first={i === 0}
                onOpenPerson={() => p.onOpenPerson(r.eventId)}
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
              color="$accentTrainer"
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
