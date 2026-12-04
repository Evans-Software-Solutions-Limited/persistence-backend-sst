import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Pressable, RefreshControl, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";
import { Card } from "@/ui/components/foundation";
import { SearchBar } from "@/ui/components/composite/SearchBar";
import { IconPlus, IconUsers, iconDefaults } from "@/ui/components/icons";
import { ErrorState, PLogoDrawLoader } from "@/ui/components";
import type { ApiError } from "@/shared/errors";
import type { TrainerClient } from "@/domain/models/trainerClient";
import {
  CLIENT_FILTERS,
  filterCounts,
  filterRoster,
  seatsEyebrow,
  type ClientFilter,
} from "@/domain/services/clientRoster.service";
import { Chip } from "@/ui/presenters/coachNotifications/kit";
import { ClientRow } from "./ClientRow";
import { ClientRowArea, type ClientRowSlots } from "./ClientRowArea";

/**
 * <ClientsListPresenter> — the coach Clients tab roster, canvas C8c
 * (PER-188): "14 OF 20 SEATS" eyebrow, "Clients" and a round violet "+" →
 * search → one row of filter pills with counts (All · Need attention · To
 * review · Ending) → the rows flat on the screen background with hairlines.
 *
 * Pure presentational; cache-first (renders whatever roster data is present,
 * blocking loader/error only when there's nothing at all). Search and the
 * selected pill are controlled by the container.
 *
 * The roster arrives pre-sorted from the backend; this presenter never
 * re-sorts — it only filters by pill and name. Pill counts are over the whole
 * roster, not the search.
 *
 * spec-12.5 decision (2026-07-16): this surface is EXEMPT from the FlashList
 * >=20-row rule and stays a ScrollView + .map: the roster is bounded by the
 * trainer's client-slot limit, and the search field would otherwise move into
 * a FlashList ListHeaderComponent, where a TextInput risks keyboard-dismiss-
 * on-keystroke the ScrollView avoids. ClientRow is still React.memo'd
 * (T-12.5.2) so unchanged rows skip re-render.
 */

export type ClientsListPresenterProps = {
  clients: TrainerClient[];
  /** Count of active-status clients (the eyebrow when uncapped). */
  activeCount: number;
  searchQuery: string;
  onSearchChange: (next: string) => void;
  /** PER-188: the selected filter pill. */
  filter: ClientFilter;
  onFilterChange: (next: ClientFilter) => void;
  isLoading: boolean;
  isRefreshing: boolean;
  error?: ApiError | null;
  onRefresh: () => void;
  onInvite: () => void;
  onOpenClient: (id: string) => void;
  /**
   * Strand-guard escape: switch back to athlete mode. The roster 403s for a
   * non-trainer who reached coach mode, and the error state is otherwise a
   * dead end (Retry just re-403s) — this offers the way out.
   */
  onSwitchToAthlete: () => void;
  /**
   * Client-slot cap context (mirrors the backend `trainer_clients` gate).
   * `clientLimit` null = unlimited/unknown (eyebrow "N ACTIVE"); a number
   * gives "N OF M SEATS". When `atCap`, the invite affordance is disabled and
   * the no-seats warning renders; `onUpgrade` routes to subscription selection.
   */
  clientLimit?: number | null;
  atCap?: boolean;
  onUpgrade?: () => void;
  /**
   * Accept/decline a client-initiated pending row (Coach Mode Phase 8 —
   * invite/QR). Omit both to render the roster with no accept/decline
   * affordance regardless of any row's status/initiatedBy.
   */
  onAcceptClient?: (relationshipId: string) => void;
  onDeclineClient?: (relationshipId: string) => void;
  /** relationshipIds with an in-flight accept/decline call (per-row busy UI). */
  pendingActionIds?: ReadonlySet<string>;
  /** Injected clock for deterministic relative-time tests. */
  now?: number;
  testID?: string;
  /** PER-125: the coach's invited clients, shown above the roster (C11e). */
  invitedSection?: ReactNode;
  /**
   * PER-151 (C8c): the expanded area's slots for an active client. Each
   * active row gets an expand control; one row is open at a time.
   */
  rowSlots?: (clientId: string) => ClientRowSlots;
  /** PER-151: the expanded row's Message button opens the client's thread. */
  onMessageClient?: (clientId: string) => void;
};

/** C8c's 44px round header button (violet for the coach "+"). */
function InviteButton(p: { onPress(): void; disabled: boolean }) {
  return (
    <Pressable
      onPress={p.onPress}
      disabled={p.disabled}
      accessibilityRole="button"
      accessibilityLabel="Invite client"
      accessibilityState={{ disabled: p.disabled }}
      hitSlop={4}
      testID="clients-invite-btn"
      style={{ opacity: p.disabled ? 0.4 : 1 }}
    >
      <View
        width={44}
        height={44}
        borderRadius={9999}
        borderWidth={1}
        borderColor="rgba(167,139,250,0.4)"
        backgroundColor="rgba(167,139,250,0.14)"
        alignItems="center"
        justifyContent="center"
        testID="clients-invite-circle"
      >
        <IconPlus size={18} strokeWidth={2.2} color="#C4B5FD" />
      </View>
    </Pressable>
  );
}

function EmptyState({
  title,
  body,
  testID,
}: {
  title: string;
  body: string;
  testID: string;
}) {
  return (
    <Card pad={24} radius={14} testID={testID} style={{ alignItems: "center" }}>
      <View
        width={56}
        height={56}
        borderRadius={9999}
        backgroundColor="$accentTrainerDim"
        alignItems="center"
        justifyContent="center"
        marginBottom={12}
      >
        <IconUsers {...iconDefaults({ size: 24 })} color="#A78BFA" />
      </View>
      <Text
        fontFamily="$display"
        fontWeight="700"
        fontSize={16}
        color="$text"
        marginBottom={4}
        textAlign="center"
      >
        {title}
      </Text>
      <Text
        fontFamily="$body"
        fontSize={13}
        color="$text3"
        textAlign="center"
        lineHeight={18}
      >
        {body}
      </Text>
    </Card>
  );
}

export function ClientsListPresenter(props: ClientsListPresenterProps) {
  const {
    clients,
    activeCount,
    searchQuery,
    onSearchChange,
    filter,
    onFilterChange,
    isLoading,
    isRefreshing,
    error,
    onRefresh,
    onInvite,
    onOpenClient,
    onSwitchToAthlete,
    clientLimit,
    atCap = false,
    onUpgrade,
    onAcceptClient,
    onDeclineClient,
    pendingActionIds,
    now: nowProp,
    testID,
  } = props;

  // spec-12.5 (T-12.5.2, PER-163): one clock per roster read, not per render.
  // A fresh `Date.now()` on every render (typing in search, opening the
  // legend, a refresh spinner) handed every memoised ClientRow a new `now`
  // and re-rendered the whole roster. "Seen 5m ago" still moves on whenever
  // the roster is re-read (pull to refresh, focus, sync).
  // oxlint-disable-next-line react/exhaustive-deps -- re-stamp per roster read
  const rosterNow = useMemo(() => Date.now(), [clients]);
  const now = nowProp ?? rosterNow;

  const insets = useSafeAreaInsets();
  // PER-151: one expanded row at a time (UI state only).
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const toggleExpand = useCallback(
    (id: string) => setExpandedId((open) => (open === id ? null : id)),
    [],
  );

  const filtered = useMemo(
    () => filterRoster(clients, filter, searchQuery, now),
    [clients, filter, searchQuery, now],
  );

  // Pill counts are over the WHOLE roster, independent of the search.
  const counts = useMemo(() => filterCounts(clients, now), [clients, now]);

  if (isLoading && clients.length === 0) {
    return (
      <View
        flex={1}
        alignItems="center"
        justifyContent="center"
        testID="clients-loader"
      >
        <PLogoDrawLoader />
      </View>
    );
  }
  if (error && clients.length === 0) {
    return (
      <View flex={1} testID="clients-error-state">
        <ErrorState
          message="Couldn't load your clients."
          onRetry={onRefresh}
          secondaryLabel="Switch to athlete mode"
          onSecondary={onSwitchToAthlete}
        />
      </View>
    );
  }

  const hasAnyClients = clients.length > 0;

  return (
    <View flex={1} paddingTop={insets.top} testID={testID}>
      <ScrollView
        testID="clients-scroll"
        contentContainerStyle={{ paddingBottom: 140 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} />
        }
      >
        <View paddingHorizontal={20} paddingTop={8}>
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={11}
            lineHeight={14}
            letterSpacing={2.6}
            color="$text3"
            testID="clients-eyebrow"
          >
            {seatsEyebrow(activeCount, clientLimit)}
          </Text>
          <View flexDirection="row" alignItems="center" gap={8}>
            <Text
              flex={1}
              fontFamily="$display"
              fontWeight="800"
              fontSize={34}
              lineHeight={40}
              letterSpacing={-1}
              color="$text"
              accessibilityRole="header"
            >
              Clients
            </Text>
            <InviteButton onPress={onInvite} disabled={atCap} />
          </View>
        </View>

        <View paddingHorizontal={20} gap={10} marginTop={10}>
          {atCap ? (
            <Card
              pad={16}
              radius={14}
              testID="clients-no-seats-warning"
              style={{ gap: 6 }}
            >
              <Text
                fontFamily="$display"
                fontWeight="700"
                fontSize={14}
                color="$text"
              >
                No client seats available
              </Text>
              <Text
                fontFamily="$body"
                fontSize={13}
                color="$text3"
                lineHeight={18}
              >
                Remove a client or change your subscription to invite more.
              </Text>
              {onUpgrade ? (
                <Pressable
                  onPress={onUpgrade}
                  accessibilityRole="button"
                  accessibilityLabel="Change subscription"
                  testID="clients-no-seats-upgrade"
                  style={({ pressed }) => ({
                    opacity: pressed ? 0.7 : 1,
                    marginTop: 4,
                  })}
                >
                  <Text
                    fontFamily="$display"
                    fontWeight="600"
                    fontSize={13}
                    color="#A78BFA"
                  >
                    Change subscription
                  </Text>
                </Pressable>
              ) : null}
            </Card>
          ) : null}

          <SearchBar
            placeholder="Search clients"
            value={searchQuery}
            onChangeText={onSearchChange}
            testID="clients-search"
          />
        </View>

        {/* One row of filter pills with counts; scrolls sideways. */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}
          style={{ marginTop: 10, flexGrow: 0 }}
          testID="clients-filters"
        >
          {CLIENT_FILTERS.map((f) => (
            <Chip
              key={f.id}
              label={f.label}
              count={counts[f.id]}
              on={filter === f.id}
              onPress={() => onFilterChange(f.id)}
              testID={`clients-filter-${f.id}`}
            />
          ))}
        </ScrollView>

        <View paddingHorizontal={20} gap={14} marginTop={6}>
          {props.invitedSection ?? null}

          {/* Client list. */}
          {!hasAnyClients ? (
            <EmptyState
              title="No clients yet"
              body="Invite your first client with the + button to start coaching."
              testID="clients-empty"
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="Nothing here"
              body="No clients match those filters."
              testID="clients-empty-filtered"
            />
          ) : (
            <View testID="clients-list">
              {filtered.map((client, i) => (
                <ClientRow
                  key={client.id}
                  client={client}
                  isLast={i === filtered.length - 1}
                  onPress={onOpenClient}
                  now={now}
                  testID={`client-row-${client.id}`}
                  onAccept={onAcceptClient}
                  onDecline={onDeclineClient}
                  busy={
                    client.relationshipId != null &&
                    (pendingActionIds?.has(client.relationshipId) ?? false)
                  }
                  onToggleExpand={
                    client.status === "active" ? toggleExpand : undefined
                  }
                  expanded={expandedId === client.id}
                  expandedArea={
                    expandedId === client.id ? (
                      <ClientRowArea
                        clientId={client.id}
                        name={client.name}
                        slots={props.rowSlots?.(client.id)}
                        onOpen={onOpenClient}
                        onMessage={props.onMessageClient}
                      />
                    ) : null
                  }
                />
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}
