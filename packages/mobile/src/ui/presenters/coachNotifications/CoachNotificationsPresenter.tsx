import type { ReactNode } from "react";
import { Pressable, RefreshControl, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";
import { ErrorState, PLogoDrawLoader } from "@/ui/components";
import {
  IconCheck,
  IconChevronD,
  IconChevronR,
  IconFilter,
  IconSettings,
} from "@/ui/components/icons";
import type {
  FeedTone,
  FeedTypeId,
} from "@/domain/services/coachNotifications.service";
import { BackButton, Chip, Initials, NoteLine, Title } from "./kit";

/**
 * <CoachNotificationsPresenter> — the coach's Notifications on iPhone
 * (canvas C10k, PER-131 part 2): what clients finished or still owe, type
 * chips with unread counts, a client filter, grouped by client so the coach
 * reviews one person at a time. Clients with nothing new fold away.
 * Settings open from the gear (as on the web, #578).
 *
 * <CoachNotificationsFilterPresenter> is C10l: types and clients, kept
 * until the coach resets them.
 */

export type NoteRowVM = {
  id: string;
  title: string;
  detail: string;
  tone: FeedTone;
  pill: string | null;
  unread: boolean;
  actionLabel: string | null;
};

export type NoteGroupVM = {
  key: string;
  name: string;
  initials: string;
  summary: string;
  unread: number;
  canOpen: boolean;
  rows: NoteRowVM[];
};

export type CoachNotificationsPresenterProps = {
  types: { id: "all" | FeedTypeId; label: string; count: number }[];
  /** The chip that's on, or null when the filter names several types. */
  type: "all" | FeedTypeId | null;
  /** "All clients", one name, or "2 clients". */
  clientLabel: string;
  groups: NoteGroupVM[];
  quiet: NoteGroupVM[];
  showQuiet: boolean;
  unreadTotal: number;
  notice: string | null;
  isLoading: boolean;
  loadError: string | null;
  isRefreshing: boolean;
  onBack(): void;
  onOpenSettings(): void;
  onOpenFilter(): void;
  onType(id: "all" | FeedTypeId): void;
  onOpenGroup(key: string): void;
  onMarkGroup(key: string): void;
  onMarkAll(): void;
  onAction(eventId: string): void;
  onShowQuiet(): void;
  onRefresh(): void;
};

const PILL: Record<FeedTone, { color: string; bg: string }> = {
  done: { color: "$success", bg: "$surface2" },
  trained: { color: "$primary", bg: "$surface2" },
  outstanding: { color: "$ember", bg: "$emberDim" },
  record: { color: "$gold", bg: "$surface2" },
  info: { color: "$text2", bg: "$surface2" },
};

function EventRow(p: { row: NoteRowVM; onAction(): void }) {
  const { row } = p;
  const pill = PILL[row.tone];
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={10}
      paddingVertical={9}
      paddingLeft={52}
      testID={`coach-note-row-${row.id}`}
    >
      <View flex={1} minWidth={0}>
        <Text
          fontFamily="$body"
          fontWeight={row.unread ? "700" : "500"}
          fontSize={14}
          color="$text"
          numberOfLines={1}
          accessibilityLabel={`${row.title}${row.unread ? ", new" : ""}`}
        >
          {row.title}
        </Text>
        {row.detail ? (
          <Text
            fontFamily="$body"
            fontSize={12}
            color="$text3"
            numberOfLines={2}
          >
            {row.detail}
          </Text>
        ) : null}
      </View>
      {row.actionLabel ? (
        <Pressable
          onPress={p.onAction}
          accessibilityRole="button"
          accessibilityLabel={`${row.actionLabel}: ${row.title}`}
          hitSlop={6}
          testID={`coach-note-action-${row.id}`}
        >
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={13}
            color="$accentTrainerBright"
          >
            {row.actionLabel}
          </Text>
        </Pressable>
      ) : row.pill ? (
        <View
          paddingHorizontal={8}
          height={22}
          borderRadius={9999}
          backgroundColor={pill.bg}
          justifyContent="center"
        >
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={11}
            color={pill.color}
          >
            {row.pill}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function Group(p: {
  group: NoteGroupVM;
  onOpen(): void;
  onMark(): void;
  onAction(id: string): void;
}) {
  const { group } = p;
  const head = (
    <View flexDirection="row" alignItems="center" gap={12}>
      <Initials initials={group.initials} />
      <View flex={1} minWidth={0}>
        <Text
          fontFamily="$body"
          fontWeight="700"
          fontSize={15}
          color="$text"
          numberOfLines={1}
        >
          {group.name}
        </Text>
        <Text fontFamily="$body" fontSize={12} color="$text3">
          {group.summary}
        </Text>
      </View>
      {group.canOpen ? <IconChevronR size={16} color="#5C5C68" /> : null}
    </View>
  );
  return (
    <View
      paddingVertical={10}
      borderBottomWidth={1}
      borderBottomColor="$border"
      accessibilityLabel={group.name}
      testID={`coach-note-group-${group.key}`}
    >
      {group.canOpen ? (
        <Pressable
          onPress={p.onOpen}
          accessibilityRole="button"
          accessibilityLabel={`Open ${group.name}, ${group.summary}`}
          testID={`coach-note-open-${group.key}`}
        >
          {head}
        </Pressable>
      ) : (
        head
      )}
      {group.rows.map((r) => (
        <EventRow key={r.id} row={r} onAction={() => p.onAction(r.id)} />
      ))}
      {group.unread > 0 ? (
        <Pressable
          onPress={p.onMark}
          accessibilityRole="button"
          accessibilityLabel={`Mark ${group.name} read`}
          testID={`coach-note-mark-${group.key}`}
        >
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={12.5}
            color="$text2"
            paddingLeft={52}
            paddingTop={4}
          >
            Mark read
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function CoachNotificationsPresenter(
  p: CoachNotificationsPresenterProps,
) {
  const insets = useSafeAreaInsets();
  let body: ReactNode;
  if (p.isLoading) {
    body = (
      <View
        paddingVertical={60}
        alignItems="center"
        testID="coach-notes-loader"
      >
        <PLogoDrawLoader />
      </View>
    );
  } else if (p.loadError) {
    body = (
      <View paddingTop={24} testID="coach-notes-error">
        <ErrorState message={p.loadError} onRetry={p.onRefresh} />
      </View>
    );
  } else {
    body = (
      <>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginTop: 14 }}
          contentContainerStyle={{ gap: 8 }}
        >
          {p.types.map((t) => (
            <Chip
              key={t.id}
              label={t.label}
              count={t.count}
              on={p.type === t.id}
              onPress={() => p.onType(t.id)}
              testID={`coach-notes-chip-${t.id}`}
            />
          ))}
        </ScrollView>
        <View flexDirection="row" alignItems="center" marginTop={12} gap={8}>
          <Pressable
            onPress={p.onOpenFilter}
            accessibilityRole="button"
            accessibilityLabel={`Clients: ${p.clientLabel}`}
            testID="coach-notes-clients"
          >
            <View
              height={34}
              paddingHorizontal={12}
              borderRadius={10}
              borderWidth={1}
              borderColor="$border2"
              backgroundColor="$surface"
              flexDirection="row"
              alignItems="center"
              gap={6}
            >
              <Text fontFamily="$body" fontSize={13} color="$text2">
                {p.clientLabel}
              </Text>
              <IconChevronD size={14} color="#8A8A98" />
            </View>
          </Pressable>
          <View flex={1} />
          {p.unreadTotal > 0 ? (
            <Pressable
              onPress={p.onMarkAll}
              accessibilityRole="button"
              testID="coach-notes-mark-all"
            >
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={13}
                color="$accentTrainerBright"
              >
                Mark all read
              </Text>
            </Pressable>
          ) : null}
        </View>
        {p.groups.length === 0 && p.quiet.length === 0 ? (
          <View
            marginTop={18}
            padding={18}
            borderRadius={14}
            backgroundColor="$surface"
            alignItems="center"
            testID="coach-notes-empty"
          >
            <Text fontFamily="$body" fontSize={13} color="$text3">
              Nothing here yet.
            </Text>
          </View>
        ) : null}
        <View marginTop={6}>
          {p.groups.map((g) => (
            <Group
              key={g.key}
              group={g}
              onOpen={() => p.onOpenGroup(g.key)}
              onMark={() => p.onMarkGroup(g.key)}
              onAction={p.onAction}
            />
          ))}
          {p.quiet.length > 0 && !p.showQuiet ? (
            <Pressable
              onPress={p.onShowQuiet}
              accessibilityRole="button"
              testID="coach-notes-show-quiet"
            >
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={13}
                color="$text2"
                paddingVertical={14}
                textAlign="center"
              >
                {`Show ${p.quiet.length} ${p.quiet.length === 1 ? "client" : "clients"} with nothing new`}
              </Text>
            </Pressable>
          ) : null}
          {p.showQuiet
            ? p.quiet.map((g) => (
                <Group
                  key={g.key}
                  group={g}
                  onOpen={() => p.onOpenGroup(g.key)}
                  onMark={() => p.onMarkGroup(g.key)}
                  onAction={p.onAction}
                />
              ))
            : null}
        </View>
      </>
    );
  }

  return (
    <View
      flex={1}
      backgroundColor="$bg"
      paddingTop={insets.top}
      testID="coach-notes"
    >
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 60 }}
        refreshControl={
          <RefreshControl refreshing={p.isRefreshing} onRefresh={p.onRefresh} />
        }
      >
        <View flexDirection="row" alignItems="center" marginTop={6}>
          <View flex={1}>
            <BackButton
              label="Today"
              onPress={p.onBack}
              testID="coach-notes-back"
            />
          </View>
          <Pressable
            onPress={p.onOpenFilter}
            accessibilityRole="button"
            accessibilityLabel="Filter notifications"
            hitSlop={6}
            testID="coach-notes-filter"
          >
            <View padding={8}>
              <IconFilter size={18} color="#C2C2CE" />
            </View>
          </Pressable>
          <Pressable
            onPress={p.onOpenSettings}
            accessibilityRole="button"
            accessibilityLabel="Notification settings"
            hitSlop={6}
            testID="coach-notes-settings"
          >
            <View padding={8}>
              <IconSettings size={18} color="#C2C2CE" />
            </View>
          </Pressable>
        </View>
        <Title>Notifications</Title>
        {p.notice ? (
          <NoteLine text={p.notice} testID="coach-notes-notice" />
        ) : null}
        {body}
      </ScrollView>
    </View>
  );
}

// ─── C10l · Filter notifications ─────────────────────────────────────────────

export type CoachNotificationsFilterPresenterProps = {
  types: { id: FeedTypeId; label: string; on: boolean }[];
  /** No client picked means every client. */
  allClients: boolean;
  people: { key: string; name: string; initials: string; on: boolean }[];
  hiddenPeople: number;
  matches: number;
  onBack(): void;
  onReset(): void;
  onToggleType(id: FeedTypeId): void;
  onAllClients(): void;
  onTogglePerson(key: string): void;
  onShowAllPeople(): void;
  onApply(): void;
};

function CheckRow(p: {
  label: string;
  on: boolean;
  onPress(): void;
  testID: string;
  initials?: string;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: p.on }}
      accessibilityLabel={p.label}
      testID={p.testID}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        minHeight={48}
        borderBottomWidth={1}
        borderBottomColor="$border"
      >
        {p.initials ? <Initials initials={p.initials} size={32} /> : null}
        <Text flex={1} fontFamily="$body" fontSize={14.5} color="$text">
          {p.label}
        </Text>
        {p.on ? <IconCheck size={18} color="#A78BFA" /> : null}
      </View>
    </Pressable>
  );
}

export function CoachNotificationsFilterPresenter(
  p: CoachNotificationsFilterPresenterProps,
) {
  const insets = useSafeAreaInsets();
  return (
    <View
      flex={1}
      backgroundColor="$bg"
      paddingTop={insets.top}
      testID="coach-notes-filter-view"
    >
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}
      >
        <View marginTop={6}>
          <BackButton
            label="Notifications"
            onPress={p.onBack}
            testID="coach-filter-back"
          />
        </View>
        <View flexDirection="row" alignItems="center">
          <View flex={1}>
            <Title>Show</Title>
          </View>
          <Pressable
            onPress={p.onReset}
            accessibilityRole="button"
            testID="coach-filter-reset"
          >
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={14}
              color="$accentTrainerBright"
            >
              Reset
            </Text>
          </Pressable>
        </View>
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={12}
          color="$text3"
          marginTop={18}
          marginBottom={4}
        >
          Types
        </Text>
        {p.types.map((t) => (
          <CheckRow
            key={t.id}
            label={t.label}
            on={t.on}
            onPress={() => p.onToggleType(t.id)}
            testID={`coach-filter-type-${t.id}`}
          />
        ))}
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={12}
          color="$text3"
          marginTop={18}
          marginBottom={4}
        >
          Clients
        </Text>
        <CheckRow
          label="All clients"
          on={p.allClients}
          onPress={p.onAllClients}
          testID="coach-filter-all-clients"
        />
        {p.people.map((w) => (
          <CheckRow
            key={w.key}
            label={w.name}
            initials={w.initials}
            on={w.on}
            onPress={() => p.onTogglePerson(w.key)}
            testID={`coach-filter-person-${w.key}`}
          />
        ))}
        {p.hiddenPeople > 0 ? (
          <Pressable
            onPress={p.onShowAllPeople}
            accessibilityRole="button"
            testID="coach-filter-more-people"
          >
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={13}
              color="$text2"
              paddingVertical={14}
            >
              {`+${p.hiddenPeople} more ${p.hiddenPeople === 1 ? "client" : "clients"}`}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={p.onApply}
          accessibilityRole="button"
          testID="coach-filter-apply"
        >
          <View
            marginTop={20}
            height={48}
            borderRadius={12}
            backgroundColor="$accentTrainer"
            alignItems="center"
            justifyContent="center"
          >
            <Text
              fontFamily="$body"
              fontWeight="700"
              fontSize={15}
              color="$accentTrainerInk"
            >
              {`Show ${p.matches} ${p.matches === 1 ? "notification" : "notifications"}`}
            </Text>
          </View>
        </Pressable>
      </ScrollView>
    </View>
  );
}
