import type { ReactNode } from "react";
import { Pressable, RefreshControl, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { ErrorState, PLogoDrawLoader } from "@/ui/components";
import { IconBell, IconCalendar, IconPlus } from "@/ui/components/icons";
import type {
  NextSession,
  StripCell,
  TodayFilterId,
  TodayTone,
} from "@/domain/services/coachNotifications.service";
import { Chip, Eyebrow, Initials, NoteLine } from "./kit";

/**
 * <CoachTodayPresenter> — the coach's Today on iPhone (canvas C2b,
 * PER-131 part 2): the header with its icons, the per-area strip, today's
 * next booking, filter chips, and one queue of what needs the coach with one
 * action per row. Five rows show; the rest fold into "+N more".
 *
 * Header icons (Brad, 29 Nov): Notifications opens its own page and shows
 * the unread count; Calendar (PER-144 part 2) sits beside it.
 *
 * Pure. Top safe-area inset is owned by the tab route.
 */

export type TodayRowVM = {
  eventId: string;
  name: string;
  initials: string;
  label: string;
  tone: TodayTone;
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
  unreadCount: number;
  /** Offline line, or null. */
  notice: string | null;
  isLoading: boolean;
  /** Nothing cached and the read failed. */
  loadError: string | null;
  isRefreshing: boolean;
  onRefresh(): void;
  onFilter(id: TodayFilterId): void;
  onShowMore(): void;
  onOpenNotifications(): void;
  /** PER-144 part 2: the Calendar icon opens the C4b calendar page. */
  onOpenCalendar?: () => void;
  onInviteClient(): void;
  onOpenPerson(eventId: string): void;
  onAction(eventId: string): void;
};

function HeaderIcon(p: {
  label: string;
  onPress(): void;
  testID: string;
  tone?: "ghost" | "trainer";
  badge?: number;
  children: ReactNode;
}) {
  const trainer = p.tone === "trainer";
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={p.label}
      hitSlop={4}
      testID={p.testID}
    >
      <View
        width={40}
        height={40}
        borderRadius={12}
        borderWidth={1}
        borderColor={trainer ? "$accentTrainer" : "$border2"}
        backgroundColor={trainer ? "$accentTrainerDim" : "$surface"}
        alignItems="center"
        justifyContent="center"
      >
        {p.children}
        {p.badge && p.badge > 0 ? (
          <View
            position="absolute"
            top={-5}
            right={-5}
            minWidth={18}
            height={18}
            paddingHorizontal={5}
            borderRadius={9999}
            backgroundColor="$accentTrainer"
            alignItems="center"
            justifyContent="center"
            testID={`${p.testID}-badge`}
          >
            <Text
              fontFamily="$mono"
              fontWeight="700"
              fontSize={10}
              color="$accentTrainerInk"
            >
              {p.badge > 99 ? "99+" : p.badge}
            </Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

function Strip(p: { cells: StripCell[] }) {
  return (
    <View
      flexDirection="row"
      marginTop={16}
      borderRadius={14}
      borderWidth={1}
      borderColor="$border"
      backgroundColor="$surface"
      testID="coach-today-strip"
    >
      {p.cells.map((c, i) => (
        <View
          key={c.key}
          flex={1}
          paddingVertical={12}
          paddingHorizontal={12}
          borderLeftWidth={i === 0 ? 0 : 1}
          borderColor="$border"
          accessible
          accessibilityLabel={`${c.value}${c.of ?? ""} ${c.label}`}
          testID={`coach-today-cell-${c.key}`}
        >
          <Text
            fontFamily="$display"
            fontWeight="800"
            fontSize={22}
            letterSpacing={-0.5}
            color="$text"
          >
            {c.value}
            {c.of ? (
              <Text fontSize={13} fontWeight="600" color="$text3">
                {c.of}
              </Text>
            ) : null}
          </Text>
          <Text fontFamily="$body" fontSize={11.5} color="$text3">
            {c.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Row(p: { row: TodayRowVM; onOpenPerson(): void; onAction(): void }) {
  const { row } = p;
  const person = (
    <View flexDirection="row" alignItems="center" gap={12} flex={1}>
      <Initials initials={row.initials} />
      <View flex={1} minWidth={0}>
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={12}
          color={row.tone === "ember" ? "$ember" : "$accentTrainerBright"}
          numberOfLines={1}
        >
          {row.label}
        </Text>
        <Text
          fontFamily="$body"
          fontWeight={row.unread ? "700" : "600"}
          fontSize={15}
          lineHeight={20}
          color="$text"
          numberOfLines={1}
        >
          {row.name}
        </Text>
        {row.facts ? (
          <Text
            fontFamily="$body"
            fontSize={12.5}
            lineHeight={17}
            color="$text3"
            numberOfLines={2}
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
      alignItems="center"
      gap={10}
      paddingVertical={11}
      borderBottomWidth={1}
      borderBottomColor="$border"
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
      <Text fontFamily="$mono" fontSize={11.5} color="$text3">
        {row.time}
      </Text>
      <Pressable
        onPress={p.onAction}
        accessibilityRole="button"
        accessibilityLabel={`${row.actionLabel}: ${row.name}, ${row.label}`}
        hitSlop={6}
        testID={`coach-today-action-${row.eventId}`}
      >
        <View
          height={34}
          paddingHorizontal={12}
          borderRadius={10}
          borderWidth={1}
          borderColor="$accentTrainer"
          backgroundColor="$accentTrainerDim"
          justifyContent="center"
        >
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={13}
            color="$accentTrainerBright"
          >
            {row.actionLabel}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

export function CoachTodayPresenter(p: CoachTodayPresenterProps) {
  const header = (
    <View flexDirection="row" alignItems="flex-end" gap={8}>
      <View flex={1}>
        <Eyebrow color="$accentTrainer">{p.dateLabel}</Eyebrow>
        <Text
          fontFamily="$display"
          fontWeight="800"
          fontSize={30}
          lineHeight={36}
          letterSpacing={-0.8}
          color="$text"
          marginTop={2}
          accessibilityRole="header"
        >
          Today
        </Text>
      </View>
      {/* PER-144 part 2: Calendar, before Notifications (Brad, 29 Nov). */}
      {p.onOpenCalendar ? (
        <HeaderIcon
          label="Calendar"
          onPress={p.onOpenCalendar}
          testID="coach-today-calendar"
        >
          <IconCalendar size={18} color="#C2C2CE" />
        </HeaderIcon>
      ) : null}
      <HeaderIcon
        label={
          p.unreadCount > 0
            ? `Notifications, ${p.unreadCount} unread`
            : "Notifications"
        }
        onPress={p.onOpenNotifications}
        badge={p.unreadCount}
        testID="coach-today-notifications"
      >
        <IconBell size={18} color="#C2C2CE" />
      </HeaderIcon>
      <HeaderIcon
        label="Invite client"
        tone="trainer"
        onPress={p.onInviteClient}
        testID="coach-today-invite"
      >
        <IconPlus size={18} color="#C4B5FD" />
      </HeaderIcon>
    </View>
  );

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
        <Strip cells={p.cells} />
        {p.next ? (
          <View
            flexDirection="row"
            alignItems="center"
            gap={8}
            marginTop={12}
            paddingVertical={12}
            paddingHorizontal={14}
            borderRadius={12}
            backgroundColor="$surface"
            testID="coach-today-next"
          >
            <IconCalendar size={16} color="#A78BFA" />
            <Text flex={1} fontFamily="$body" fontSize={13.5} color="$text">
              <Text color="$text3">Next </Text>
              <Text fontFamily="$mono">{p.next.time}</Text>
              {` · ${p.next.title} · ${p.next.kind}`}
            </Text>
          </View>
        ) : null}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginTop: 14 }}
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
            marginTop={18}
            padding={18}
            borderRadius={14}
            backgroundColor="$surface"
            alignItems="center"
            gap={4}
            testID="coach-today-empty"
          >
            <Text fontFamily="$display" fontWeight="700" fontSize={16}>
              All clear
            </Text>
            <Text fontFamily="$body" fontSize={12.5} color="$text3">
              Nothing needs you right now.
            </Text>
          </View>
        ) : (
          <View marginTop={4} testID="coach-today-queue">
            {p.rows.map((r) => (
              <Row
                key={r.eventId}
                row={r}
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
              color="$accentTrainerBright"
              paddingVertical={14}
              textAlign="center"
            >
              {p.moreLabel}
            </Text>
          </Pressable>
        ) : null}
      </>
    );
  }

  return (
    <View flex={1} testID="coach-today">
      <ScrollView
        testID="coach-today-scroll"
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 140,
        }}
        refreshControl={
          <RefreshControl refreshing={p.isRefreshing} onRefresh={p.onRefresh} />
        }
      >
        {header}
        {p.notice ? (
          <NoteLine text={p.notice} testID="coach-today-notice" />
        ) : null}
        {body}
      </ScrollView>
    </View>
  );
}
