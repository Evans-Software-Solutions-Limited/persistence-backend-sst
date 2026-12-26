import { ScreenShell } from "@/ui/components/ScreenShell";
import { HeaderIconButton } from "@/ui/components/foundation/HeaderBar";
import type { CoachTextTranslation } from "@/domain/models/coachText";
import { CoachText, useCoachText } from "@/ui/components/translation/CoachText";
import { NotTranslatedLine } from "@/ui/components/translation/TranslationLine";
import type { ReactNode } from "react";
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  View as RNView,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";
import { ErrorState, PLogoDrawLoader } from "@/ui/components";
import { TextAction } from "@/ui/components/composite/Flat";
import {
  SwipeToRemove,
  useSwipeRowAccessibility,
} from "@/ui/components/composite/SwipeToRemove";
import {
  IconCheck,
  IconChevronD,
  IconChevronR,
  IconSearch,
  IconUsers,
} from "@/ui/components/icons";
import type {
  FeedTone,
  FeedTypeId,
} from "@/domain/services/coachNotifications.service";
import { Chip, Initials, NoteLine } from "./kit";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <CoachNotificationsPresenter> — the coach's Notifications on iPhone
 * (canvas C10k, PER-131 part 2): what clients finished or still owe, type
 * chips with unread counts, a client filter, grouped by client so the coach
 * reviews one person at a time. Clients with nothing new fold away.
 * PER-187: the header's round search button and the full-width "All
 * clients" field both open the C10l filter. Notification settings open from
 * Coach You → Settings (C2c, PER-216), so there's no gear here.
 *
 * <CoachNotificationsFilterPresenter> is C10l: a bottom sheet over
 * Notifications with types and clients, kept until the coach resets them.
 */

export type NoteRowVM = {
  id: string;
  title: string;
  detail: string;
  /** `detail` with the client's note translated (PER-246). */
  detailTranslation?: CoachTextTranslation;
  /** H9: their client hasn't turned translation on. */
  notTranslated?: boolean;
  /** Who wrote the note, when they have a name. */
  clientName: string | null;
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
  onOpenFilter(): void;
  onType(id: "all" | FeedTypeId): void;
  onOpenGroup(key: string): void;
  onMarkGroup(key: string): void;
  onMarkAll(): void;
  /** Swiped away, or removed with a screen reader. */
  onRemove(eventId: string): void;
  /** Everything the filter shows. */
  onClearAll(): void;
  onAction(eventId: string): void;
  onShowQuiet(): void;
  onRefresh(): void;
};

const PILL: Record<FeedTone, { color: string; bg: string }> = {
  done: { color: "$successText", bg: "$surface2" },
  trained: { color: "$primaryText", bg: "$surface2" },
  outstanding: { color: "$emberText", bg: "$emberDim" },
  record: { color: "$goldText", bg: "$surface2" },
  info: { color: "$text2", bg: "$surface2" },
};

function EventRow(p: { row: NoteRowVM; onAction(): void }) {
  const t = useT();
  const { row } = p;
  const text = useCoachText();
  const detail = text({
    original: row.detail,
    translation: row.detailTranslation,
  });
  const pill = PILL[row.tone];
  const swipeActions = useSwipeRowAccessibility();
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={8}
      paddingVertical={6}
      paddingLeft={44}
      testID={`coach-note-row-${row.id}`}
    >
      <View flex={1} minWidth={0}>
        {/* A plain view: iOS drops custom actions put on text itself. */}
        <RNView
          accessible
          accessibilityLabel={
            row.unread
              ? t("coach:notices.titleNew", { title: row.title })
              : row.title
          }
          testID={`coach-note-title-${row.id}`}
          {...swipeActions}
        >
          <Text
            fontFamily="$body"
            fontWeight={row.unread ? "700" : "500"}
            fontSize={14}
            color="$text"
            numberOfLines={1}
          >
            {row.title}
          </Text>
        </RNView>
        {row.detail ? (
          <CoachText shown={detail} authorName={row.clientName}>
            <Text
              fontFamily="$body"
              fontSize={12}
              color="$text3"
              numberOfLines={2}
            >
              {detail.texts[0]}
            </Text>
          </CoachText>
        ) : null}
        {row.notTranslated ? (
          <View marginTop={6}>
            <NotTranslatedLine testID={`coach-note-not-translated-${row.id}`} />
          </View>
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
  onRemove(id: string): void;
  onAction(id: string): void;
}) {
  const { color } = usePalette();
  const t = useT();
  const { group } = p;
  const head = (
    <View flexDirection="row" alignItems="center" gap={10}>
      <Initials initials={group.initials} size={34} />
      <View flex={1} minWidth={0}>
        <Text
          fontFamily="$body"
          fontWeight="600"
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
      {group.canOpen ? <IconChevronR size={16} color={color.$text4} /> : null}
    </View>
  );
  return (
    <View
      marginTop={10}
      paddingTop={12}
      paddingBottom={4}
      borderTopWidth={1}
      borderTopColor="$border2"
      accessibilityLabel={group.name}
      testID={`coach-note-group-${group.key}`}
    >
      {group.canOpen ? (
        <Pressable
          onPress={p.onOpen}
          accessibilityRole="button"
          accessibilityLabel={t("coach:notices.openGroup", {
            name: group.name,
            summary: group.summary,
          })}
          testID={`coach-note-open-${group.key}`}
        >
          {head}
        </Pressable>
      ) : (
        head
      )}
      {group.rows.map((r) => (
        <SwipeToRemove
          key={r.id}
          testID={`coach-note-swipe-${r.id}`}
          label={t("account:notices.remove")}
          accessibilityLabel={t("account:notices.removeRow")}
          onRemove={() => p.onRemove(r.id)}
        >
          <EventRow row={r} onAction={() => p.onAction(r.id)} />
        </SwipeToRemove>
      ))}
      {group.unread > 0 ? (
        <Pressable
          onPress={p.onMark}
          accessibilityRole="button"
          accessibilityLabel={t("coach:notices.markNamed", {
            name: group.name,
          })}
          testID={`coach-note-mark-${group.key}`}
        >
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={12.5}
            color="$text2"
            paddingLeft={44}
            paddingTop={4}
          >
            {t("coach:notices.mark")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function CoachNotificationsPresenter(
  p: CoachNotificationsPresenterProps,
) {
  const { color } = usePalette();
  const t = useT();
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
          style={{ marginTop: 10 }}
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
        {/* C10k: a full-width field with the people icon. */}
        <Pressable
          onPress={p.onOpenFilter}
          accessibilityRole="button"
          accessibilityLabel={t("coach:notices.clients", {
            name: p.clientLabel,
          })}
          testID="coach-notes-clients"
        >
          <View
            marginTop={8}
            height={44}
            paddingHorizontal={14}
            borderRadius={12}
            borderWidth={1}
            borderColor="$hairline"
            backgroundColor="$surface2"
            flexDirection="row"
            alignItems="center"
            gap={10}
          >
            <IconUsers size={16} color={color.$text3} />
            <Text
              flex={1}
              fontFamily="$body"
              fontWeight="500"
              fontSize={14}
              color="$text"
              numberOfLines={1}
            >
              {p.clientLabel}
            </Text>
            <IconChevronD size={16} color={color.$text3} />
          </View>
        </Pressable>
        {p.unreadTotal > 0 ? (
          <View alignItems="flex-end" marginTop={10}>
            <Pressable
              onPress={p.onMarkAll}
              accessibilityRole="button"
              hitSlop={8}
              testID="coach-notes-mark-all"
            >
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={13}
                color="$accentTrainerBright"
              >
                {t("coach:notices.markAll")}
              </Text>
            </Pressable>
          </View>
        ) : null}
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
              {t("coach:notices.none")}
            </Text>
          </View>
        ) : null}
        <View>
          {p.groups.map((g) => (
            <Group
              key={g.key}
              group={g}
              onOpen={() => p.onOpenGroup(g.key)}
              onMark={() => p.onMarkGroup(g.key)}
              onRemove={p.onRemove}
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
                {t("coach:notices.showQuiet", { count: p.quiet.length })}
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
                  onRemove={p.onRemove}
                  onAction={p.onAction}
                />
              ))
            : null}
        </View>
      </>
    );
  }

  return (
    <ScreenShell
      template="pushed"
      title={t("notifications")}
      onBack={p.onBack}
      backLabel={t("coach:notices.back")}
      backTestID="coach-notes-back"
      action={
        <View flexDirection="row" alignItems="center">
          <HeaderIconButton
            icon={IconSearch}
            label={t("coach:notices.filter")}
            onPress={p.onOpenFilter}
            testID="coach-notes-filter"
          />
          {p.groups.length + p.quiet.length > 0 ? (
            <TextAction onPress={p.onClearAll} testID="coach-notes-clear-all">
              {t("account:notices.clearAll")}
            </TextAction>
          ) : null}
        </View>
      }
      testID="coach-notes"
    >
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 60,
        }}
        refreshControl={
          <RefreshControl refreshing={p.isRefreshing} onRefresh={p.onRefresh} />
        }
      >
        {p.notice ? (
          <NoteLine text={p.notice} testID="coach-notes-notice" />
        ) : null}
        {body}
      </ScrollView>
    </ScreenShell>
  );
}

// ─── C10l · Filter notifications ─────────────────────────────────────────────

export type CoachNotificationsFilterPresenterProps = {
  /** The sheet is open over Notifications. */
  visible: boolean;
  types: { id: FeedTypeId; label: string; on: boolean }[];
  /** No client picked means every client. */
  allClients: boolean;
  people: { key: string; name: string; initials: string; on: boolean }[];
  hiddenPeople: number;
  matches: number;
  onClose(): void;
  onReset(): void;
  onToggleType(id: FeedTypeId): void;
  onAllClients(): void;
  onTogglePerson(key: string): void;
  onShowAllPeople(): void;
  onApply(): void;
};

/** The canvas `.box`: a 24pt square checkbox, filled violet when ticked. */
function Box(p: { on: boolean; testID: string }) {
  const { color } = usePalette();
  return (
    <View
      width={24}
      height={24}
      borderRadius={7}
      alignItems="center"
      justifyContent="center"
      borderWidth={p.on ? 0 : 1.5}
      borderColor="$controlLine"
      backgroundColor={p.on ? "$accentTrainer" : "transparent"}
      outlineStyle="solid"
      outlineWidth={1}
      outlineColor={p.on ? "$accentTrainerEdge" : "transparent"}
      outlineOffset={-1}
      testID={p.testID}
    >
      {p.on ? <IconCheck size={14} color={color.$accentTrainerInk} /> : null}
    </View>
  );
}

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
        minHeight={44}
        paddingVertical={8}
        borderBottomWidth={1}
        borderBottomColor="$border"
      >
        {p.initials ? <Initials initials={p.initials} size={30} /> : null}
        <Text
          flex={1}
          fontFamily="$body"
          fontWeight="500"
          fontSize={14.5}
          color="$text"
          numberOfLines={1}
        >
          {p.label}
        </Text>
        <Box on={p.on} testID={`${p.testID}-box`} />
      </View>
    </Pressable>
  );
}

function SheetLabel(p: { children: string; first?: boolean }) {
  return (
    <Text
      fontFamily="$body"
      fontWeight="600"
      fontSize={12.5}
      lineHeight={16}
      color="$text2"
      marginTop={p.first ? 6 : 12}
      marginBottom={2}
    >
      {p.children}
    </Text>
  );
}

export function CoachNotificationsFilterPresenter(
  p: CoachNotificationsFilterPresenterProps,
) {
  const { color, pick } = usePalette();
  const t = useT();
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={p.visible}
      transparent
      animationType="slide"
      onRequestClose={p.onClose}
    >
      <View
        flex={1}
        justifyContent="flex-end"
        backgroundColor={pick("rgba(5,6,10,0.62)", color.$scrim)}
        testID="coach-notes-filter-view"
      >
        {/* Tapping above the sheet closes it without applying. */}
        <Pressable
          style={{ flex: 1 }}
          onPress={p.onClose}
          accessibilityRole="button"
          accessibilityLabel={t("coach:notices.closeFilter")}
          testID="coach-filter-close"
        />
        <View
          maxHeight="88%"
          backgroundColor="$surface"
          borderTopLeftRadius={28}
          borderTopRightRadius={28}
          borderWidth={1}
          borderBottomWidth={0}
          borderColor="$border2"
          paddingTop={10}
          paddingHorizontal={20}
          paddingBottom={Math.max(insets.bottom, 12) + 16}
          testID="coach-filter-sheet"
        >
          <View
            width={36}
            height={4}
            borderRadius={9999}
            backgroundColor="$surface5"
            alignSelf="center"
            marginBottom={10}
          />
          <View flexDirection="row" alignItems="center">
            <Text
              flex={1}
              fontFamily="$body"
              fontWeight="700"
              fontSize={20}
              lineHeight={26}
              color="$text"
              accessibilityRole="header"
            >
              {t("coach:notices.show")}
            </Text>
            <Pressable
              onPress={p.onReset}
              accessibilityRole="button"
              hitSlop={8}
              testID="coach-filter-reset"
            >
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={13}
                color="$accentTrainerText"
              >
                {t("coach:notices.reset")}
              </Text>
            </Pressable>
          </View>
          <ScrollView style={{ flexGrow: 0 }}>
            <SheetLabel first>{t("coach:notices.types")}</SheetLabel>
            {p.types.map((t) => (
              <CheckRow
                key={t.id}
                label={t.label}
                on={t.on}
                onPress={() => p.onToggleType(t.id)}
                testID={`coach-filter-type-${t.id}`}
              />
            ))}
            <SheetLabel>{t("coach:words.clientsLabel")}</SheetLabel>
            <CheckRow
              label={t("coach:notices.allClients")}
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
                  lineHeight={18}
                  color="$accentTrainerText"
                  paddingTop={12}
                >
                  {t("coach:notices.moreClients", { count: p.hiddenPeople })}
                </Text>
              </Pressable>
            ) : null}
          </ScrollView>
          <Pressable
            onPress={p.onApply}
            accessibilityRole="button"
            testID="coach-filter-apply"
          >
            <View
              marginTop={12}
              height={52}
              borderRadius={14}
              backgroundColor="$accentTrainer"
              outlineStyle="solid"
              outlineWidth={1}
              outlineColor="$accentTrainerEdge"
              outlineOffset={-1}
              alignItems="center"
              justifyContent="center"
            >
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={15}
                color="$accentTrainerInk"
              >
                {t("coach:notices.showCount", { count: p.matches })}
              </Text>
            </View>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
