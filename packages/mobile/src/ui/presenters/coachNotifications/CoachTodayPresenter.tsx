import type { ReactNode } from "react";
import { Pressable, RefreshControl, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { ErrorState, PLogoDrawLoader } from "@/ui/components";
import {
  IconBell,
  IconCalendar,
  IconChevronR,
  IconClipboardCheck,
  IconDumbbell,
  IconLayers,
  IconMessage,
  IconPlus,
  IconSearch,
  IconUser,
  IconVideo,
} from "@/ui/components/icons";
import type {
  NextSession,
  StripCell,
  TodayBadge,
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
 * PER-186 (canvas C2b): 44px round header buttons, Search first; a
 * hairline strip with uppercase eyebrows and mono numbers; queue rows with an
 * uppercase eyebrow and a type badge on the avatar; a Next row with a
 * chevron. Adherence stays per area (Training x/y, Calories x/y) in the
 * strip's styling, never one blended cell (Brad, 3 Dec).
 *
 * Header icons: the bell stays (C10k: "Bell on Today") with its unread
 * count; Calendar (PER-144 part 2) stays until Today has the C4b Queue |
 * Calendar tabs (PER-195).
 *
 * Pure. Top safe-area inset is owned by the tab route.
 */

export type TodayRowVM = {
  eventId: string;
  name: string;
  initials: string;
  label: string;
  tone: TodayTone;
  /** The small type badge on the avatar (C2b), or none. */
  badge: TodayBadge | null;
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
  /** PER-186: Search (C2b) opens the client list and its search. */
  onOpenSearch?: () => void;
  /** PER-186: the Next row opens today's schedule. */
  onOpenNext?: () => void;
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
        width={44}
        height={44}
        borderRadius={9999}
        borderWidth={1}
        borderColor={trainer ? "rgba(167,139,250,0.4)" : "$border"}
        backgroundColor={
          trainer ? "rgba(167,139,250,0.14)" : "rgba(255,255,255,0.06)"
        }
        alignItems="center"
        justifyContent="center"
        testID={`${p.testID}-circle`}
      >
        {p.children}
        {p.badge && p.badge > 0 ? (
          <View
            position="absolute"
            top={-3}
            right={-3}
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

/**
 * C2b strip: no card, a hairline above and below, a hairline between cells,
 * mono numbers over uppercase eyebrows.
 */
function Strip(p: { cells: StripCell[] }) {
  return (
    <View
      flexDirection="row"
      marginTop={16}
      paddingVertical={12}
      borderTopWidth={1}
      borderBottomWidth={1}
      borderColor="$border2"
      testID="coach-today-strip"
    >
      {p.cells.map((c, i) => (
        <View
          key={c.key}
          flex={1}
          minWidth={0}
          gap={3}
          paddingLeft={i === 0 ? 0 : 14}
          borderLeftWidth={i === 0 ? 0 : 1}
          borderLeftColor="rgba(255,255,255,0.08)"
          accessible
          accessibilityLabel={`${c.value}${c.of ?? ""} ${c.label}`}
          testID={`coach-today-cell-${c.key}`}
        >
          <Text
            fontFamily="$mono"
            fontWeight="700"
            fontSize={20}
            lineHeight={24}
            letterSpacing={-0.5}
            color="$text"
            numberOfLines={1}
          >
            {c.value}
            {c.of ? (
              <Text
                fontFamily="$mono"
                fontWeight="500"
                fontSize={12}
                color="$text3"
              >
                {c.of}
              </Text>
            ) : null}
          </Text>
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={10}
            lineHeight={12}
            letterSpacing={1.6}
            textTransform="uppercase"
            color="$text3"
            numberOfLines={1}
          >
            {c.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

const BADGE_ICON: Record<TodayBadge, typeof IconClipboardCheck> = {
  answers: IconClipboardCheck,
  missed: IconCalendar,
  training: IconDumbbell,
  programme: IconLayers,
  client: IconUser,
  message: IconMessage,
};

/** The canvas tag colours: blue for a message, ember for a flag, else violet. */
function badgeColor(badge: TodayBadge, tone: TodayTone): string {
  if (badge === "message") return "#60A5FA";
  return tone === "ember" ? "#FB923C" : "#A78BFA";
}

/** C2b avatar with its type badge at the bottom right. */
function Avatar(p: { row: TodayRowVM }) {
  const { row } = p;
  const Icon = row.badge ? BADGE_ICON[row.badge] : null;
  return (
    <View width={40} height={40}>
      <Initials initials={row.initials} />
      {Icon && row.badge ? (
        <View
          position="absolute"
          right={-3}
          bottom={-3}
          width={20}
          height={20}
          borderRadius={9999}
          borderWidth={2}
          borderColor="$bg"
          backgroundColor="$surface"
          alignItems="center"
          justifyContent="center"
          testID={`coach-today-badge-${row.eventId}`}
        >
          <Icon size={11} color={badgeColor(row.badge, row.tone)} />
        </View>
      ) : null}
    </View>
  );
}

function Row(p: { row: TodayRowVM; onOpenPerson(): void; onAction(): void }) {
  const { row } = p;
  const person = (
    <View flexDirection="row" alignItems="center" gap={12} flex={1}>
      <Avatar row={row} />
      <View flex={1} minWidth={0} gap={2}>
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={10}
          lineHeight={12}
          letterSpacing={1.4}
          textTransform="uppercase"
          color={row.tone === "ember" ? "$ember" : "$accentTrainer"}
          numberOfLines={1}
          testID={`coach-today-label-${row.eventId}`}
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
      alignItems="center"
      gap={12}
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
          height={36}
          paddingHorizontal={14}
          borderRadius={9999}
          borderWidth={1}
          borderColor="rgba(167,139,250,0.45)"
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

/** C2b "Next 12:30 · Priya Shah · Video call ›": a hairline row. */
function NextRow(p: { next: NextSession; onPress?: () => void }) {
  const { next } = p;
  const content = (
    <View
      flexDirection="row"
      alignItems="center"
      gap={10}
      paddingVertical={12}
      borderBottomWidth={1}
      borderBottomColor="rgba(255,255,255,0.08)"
    >
      {next.video ? (
        <IconVideo size={16} color="#A78BFA" />
      ) : (
        <IconCalendar size={16} color="#A78BFA" />
      )}
      <Text
        flex={1}
        fontFamily="$body"
        fontWeight="500"
        fontSize={13.5}
        lineHeight={18}
        color="$text"
        numberOfLines={1}
      >
        <Text color="$text3">Next </Text>
        <Text fontFamily="$mono">{next.time}</Text>
        {` · ${next.title} · ${next.kind}`}
      </Text>
      {p.onPress ? <IconChevronR size={16} color="#5C5C68" /> : null}
    </View>
  );
  if (!p.onPress) return <View testID="coach-today-next">{content}</View>;
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={`Next ${next.time}, ${next.title}, ${next.kind}`}
      testID="coach-today-next"
    >
      {content}
    </Pressable>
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
      {p.onOpenSearch ? (
        <HeaderIcon
          label="Search clients"
          onPress={p.onOpenSearch}
          testID="coach-today-search"
        >
          <IconSearch size={18} color="#F4F4F8" />
        </HeaderIcon>
      ) : null}
      {/* PER-144 part 2: Calendar, before Notifications (Brad, 29 Nov). */}
      {p.onOpenCalendar ? (
        <HeaderIcon
          label="Calendar"
          onPress={p.onOpenCalendar}
          testID="coach-today-calendar"
        >
          <IconCalendar size={18} color="#F4F4F8" />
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
        <IconBell size={18} color="#F4F4F8" />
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
        {p.next ? <NextRow next={p.next} onPress={p.onOpenNext} /> : null}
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
