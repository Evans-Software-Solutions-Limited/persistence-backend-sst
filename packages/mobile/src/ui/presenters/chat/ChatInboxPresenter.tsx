import { Pressable, RefreshControl } from "react-native";
import { KeyboardAwareScroll } from "@/ui/components/foundation/KeyboardAwareScroll";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";

import { IconPlus, IconSearch, IconWifiOff } from "@/ui/components/icons";
import {
  avatarTone,
  type InboxFilter,
  type InboxRow,
} from "@/domain/services/chat.service";

/**
 * <ChatInboxPresenter> — the coach Messages tab (canvas C6c, PER-136,
 * PER-192). Title with the New message (+) button, search, All / Unread
 * chips, then one row per client, newest first, each with its own avatar
 * tint; unread rows in bold with a violet count. A thread whose coaching
 * ended stays (read-only, C9d) and says so.
 */
export type ChatInboxPresenterProps = {
  rows: readonly InboxRow[];
  unreadCount: number;
  filter: InboxFilter;
  query: string;
  /** A line above the list: offline, or chat not available. */
  notice: string | null;
  isRefreshing: boolean;
  /** Nothing cached and nothing loaded yet. */
  isEmpty: boolean;
  onQuery(q: string): void;
  onFilter(f: InboxFilter): void;
  onOpen(channelId: string): void;
  onRefresh(): void;
  /** C6c +: start a message to a client. */
  onNewMessage(): void;
};

function Chip(p: {
  label: string;
  count?: number;
  on: boolean;
  onPress(): void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: p.on }}
      accessibilityLabel={p.count ? `${p.label}, ${p.count}` : p.label}
      hitSlop={{ top: 5, bottom: 5 }}
      testID={p.testID}
    >
      <View
        height={34}
        paddingHorizontal={13}
        borderRadius={9999}
        borderWidth={1}
        borderColor={p.on ? "rgba(167,139,250,0.5)" : "$border2"}
        backgroundColor={p.on ? "rgba(167,139,250,0.14)" : "$surface"}
        flexDirection="row"
        alignItems="center"
        gap={6}
      >
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={13}
          color={p.on ? "$text" : "$text2"}
        >
          {p.label}
        </Text>
        {p.count ? (
          <Text
            fontFamily="$mono"
            fontWeight="600"
            fontSize={12}
            color={p.on ? "$accentTrainerBright" : "$text3"}
          >
            {p.count}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export function ChatAvatar(p: {
  initials: string;
  size?: number;
  /** The person's id: picks their C6c tint. */
  toneId: string;
}) {
  const size = p.size ?? 40;
  const tone = avatarTone(p.toneId);
  return (
    <View
      width={size}
      height={size}
      borderRadius={9999}
      backgroundColor={tone.bg}
      alignItems="center"
      justifyContent="center"
    >
      <Text fontFamily="$body" fontWeight="700" fontSize={13} color={tone.fg}>
        {p.initials}
      </Text>
    </View>
  );
}

function Row(p: { row: InboxRow; onPress(): void }) {
  const { row } = p;
  const bold = row.unread > 0;
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={`${row.name}${bold ? `, ${row.unread} unread` : ""}${row.frozen ? ", coaching ended" : ""}. ${row.preview}`}
      testID={`chat-inbox-row-${row.channelId}`}
      style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={10}
        paddingVertical={10}
        borderBottomWidth={1}
        borderBottomColor="$border"
      >
        <ChatAvatar
          initials={row.initials}
          size={40}
          toneId={row.otherPartyId}
        />
        <View flex={1} minWidth={0} gap={2}>
          <View flexDirection="row" alignItems="center" gap={8}>
            <Text
              flex={1}
              numberOfLines={1}
              fontFamily="$body"
              fontWeight={bold ? "700" : "600"}
              fontSize={14}
              lineHeight={20}
              color="$text"
            >
              {row.name}
            </Text>
            <Text fontFamily="$mono" fontSize={11} color="$text3">
              {row.time}
            </Text>
          </View>
          <View flexDirection="row" alignItems="center" gap={8}>
            <Text
              flex={1}
              numberOfLines={1}
              fontFamily="$body"
              fontSize={12.5}
              lineHeight={17}
              color={bold ? "$text" : "$text3"}
            >
              {row.frozen ? `Coaching ended · ${row.preview}` : row.preview}
            </Text>
            {row.waiting ? (
              <Text fontFamily="$body" fontSize={11} color="$warning">
                Waiting to send
              </Text>
            ) : null}
            {bold ? (
              <View
                minWidth={18}
                height={18}
                paddingHorizontal={5}
                borderRadius={9999}
                backgroundColor="$accentTrainer"
                alignItems="center"
                justifyContent="center"
              >
                <Text
                  fontFamily="$mono"
                  fontWeight="700"
                  fontSize={10}
                  color="$accentTrainerInk"
                >
                  {row.unread}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </Pressable>
  );
}

export function ChatInboxPresenter(p: ChatInboxPresenterProps) {
  const insets = useSafeAreaInsets();
  return (
    <View flex={1} paddingTop={insets.top} testID="chat-inbox">
      <KeyboardAwareScroll
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 120 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={p.isRefreshing} onRefresh={p.onRefresh} />
        }
      >
        <View flexDirection="row" alignItems="center" gap={8} marginTop={18}>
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
            Messages
          </Text>
          <Pressable
            onPress={p.onNewMessage}
            accessibilityRole="button"
            accessibilityLabel="New message"
            testID="chat-inbox-new"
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
            >
              <IconPlus size={18} color="#C4B5FD" />
            </View>
          </Pressable>
        </View>
        <View
          marginTop={12}
          height={44}
          borderRadius={12}
          backgroundColor="$surface"
          borderWidth={1}
          borderColor="$border2"
          flexDirection="row"
          alignItems="center"
          gap={10}
          paddingHorizontal={14}
        >
          <IconSearch size={16} color="#8A8A98" />
          <TextInput
            value={p.query}
            onChangeText={p.onQuery}
            placeholder="Search messages"
            placeholderTextColor="#8A8A98"
            accessibilityLabel="Search messages"
            style={{ flex: 1, color: "#F4F4F8", fontSize: 14 }}
            testID="chat-inbox-search"
          />
        </View>
        <View flexDirection="row" gap={8} marginTop={10} marginBottom={6}>
          <Chip
            label="All"
            on={p.filter === "all"}
            onPress={() => p.onFilter("all")}
            testID="chat-inbox-all"
          />
          <Chip
            label="Unread"
            count={p.unreadCount}
            on={p.filter === "unread"}
            onPress={() => p.onFilter("unread")}
            testID="chat-inbox-unread"
          />
        </View>
        {p.notice ? (
          <View
            flexDirection="row"
            alignItems="center"
            gap={8}
            marginTop={8}
            paddingVertical={10}
            paddingHorizontal={12}
            borderRadius={12}
            backgroundColor="$surface"
            testID="chat-inbox-notice"
          >
            <IconWifiOff size={14} color="#8A8A98" />
            <Text flex={1} fontFamily="$body" fontSize={12.5} color="$text2">
              {p.notice}
            </Text>
          </View>
        ) : null}
        {p.rows.map((row) => (
          <Row
            key={row.channelId}
            row={row}
            onPress={() => p.onOpen(row.channelId)}
          />
        ))}
        {p.rows.length === 0 ? (
          <Text
            marginTop={24}
            fontFamily="$body"
            fontSize={13.5}
            lineHeight={19}
            color="$text3"
            textAlign="center"
            testID="chat-inbox-empty"
          >
            {p.isEmpty
              ? "No conversations yet. Each client you coach gets a thread here."
              : p.filter === "unread"
                ? "You're all caught up."
                : "No messages match your search."}
          </Text>
        ) : null}
      </KeyboardAwareScroll>
    </View>
  );
}
