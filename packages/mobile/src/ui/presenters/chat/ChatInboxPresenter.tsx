import { Pressable, RefreshControl } from "react-native";
import { KeyboardAwareScroll } from "@/ui/components/foundation/KeyboardAwareScroll";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Text, View } from "@tamagui/core";
import { InitialsDisc, useFlatHairline } from "@/ui/components/composite/Flat";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { HeaderIconButton } from "@/ui/components/foundation";
import { IconPlus, IconSearch, IconWifiOff } from "@/ui/components/icons";
import {
  avatarToneIndex,
  type InboxFilter,
  type InboxRow,
} from "@/domain/services/chat.service";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";
import { useAvatarTones } from "@/ui/components/foundation/avatarTones";

/**
 * <ChatInboxPresenter> — the coach Messages page (canvas C6c, PER-136,
 * PER-192). The app header with New message (+), search, All / Unread
 * chips, then one flat row per client, newest first (PER-247, canvas C2);
 * unread rows in bold with a violet count. A thread whose coaching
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
  onBack(): void;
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
  const { color, edge, pick, wash } = usePalette();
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
        borderColor={
          p.on
            ? pick(edge("accentTrainer", 0.5), color.$accentTrainerLine)
            : "$border2"
        }
        backgroundColor={p.on ? wash("accentTrainer", 0.14) : "$surface"}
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
  const tone = useAvatarTones()[avatarToneIndex(p.toneId)]!;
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

function Row(p: { row: InboxRow; first: boolean; onPress(): void }) {
  const t = useT();
  const hairline = useFlatHairline();
  const { row } = p;
  const bold = row.unread > 0;
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={`${row.name}${bold ? t("together:chat.inbox.unreadSuffix", { number: row.unread }) : ""}${row.frozen ? t("together:chat.inbox.endedSuffix") : ""}. ${row.preview}`}
      testID={`chat-inbox-row-${row.channelId}`}
      style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        paddingVertical={12}
        borderTopWidth={p.first ? 0 : 1}
        style={{ borderTopColor: hairline }}
      >
        <InitialsDisc initials={row.initials} size={40} />
        <View flex={1} minWidth={0}>
          <Text
            numberOfLines={1}
            fontFamily="$display"
            fontWeight={bold ? "700" : "500"}
            fontSize={14}
            lineHeight={20}
            color="$text"
          >
            {row.name}
          </Text>
          <Text
            numberOfLines={1}
            fontFamily="$body"
            fontSize={12}
            lineHeight={17}
            color={bold ? "$text" : "$text3"}
          >
            {row.frozen
              ? t("together:chat.inbox.ended", { preview: row.preview })
              : row.preview}
          </Text>
          {row.waiting ? (
            <Text
              fontFamily="$body"
              fontSize={11}
              lineHeight={15}
              color="$warningText"
            >
              {t("together:chat.waiting")}
            </Text>
          ) : null}
        </View>
        <View alignItems="flex-end" gap={4}>
          <Text fontFamily="$mono" fontSize={11} lineHeight={14} color="$text3">
            {row.time}
          </Text>
          {bold ? (
            <View
              minWidth={16}
              height={16}
              paddingHorizontal={4}
              borderRadius={5}
              backgroundColor="$accentTrainer"
              outlineWidth={1}
              outlineColor="$accentTrainerEdge"
              outlineOffset={-1}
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
    </Pressable>
  );
}

export function ChatInboxPresenter(p: ChatInboxPresenterProps) {
  const t = useT();
  const { color } = usePalette();
  return (
    <ScreenShell
      template="pushed"
      title={t("messages")}
      onBack={p.onBack}
      action={
        <HeaderIconButton
          icon={IconPlus}
          label={t("together:chat.new.title")}
          onPress={p.onNewMessage}
          testID="chat-inbox-new"
        />
      }
      testID="chat-inbox"
    >
      <KeyboardAwareScroll
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 120 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={p.isRefreshing} onRefresh={p.onRefresh} />
        }
      >
        <View
          marginTop={14}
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
          <IconSearch size={16} color={color.$text3} />
          <TextInput
            value={p.query}
            onChangeText={p.onQuery}
            placeholder={t("together:chat.inbox.search")}
            placeholderTextColor={color.$text3}
            accessibilityLabel={t("together:chat.inbox.search")}
            style={{ flex: 1, color: color.$text, fontSize: 14 }}
            testID="chat-inbox-search"
          />
        </View>
        <View flexDirection="row" gap={8} marginTop={10} marginBottom={6}>
          <Chip
            label={t("together:chat.inbox.all")}
            on={p.filter === "all"}
            onPress={() => p.onFilter("all")}
            testID="chat-inbox-all"
          />
          <Chip
            label={t("together:chat.inbox.unread")}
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
            <IconWifiOff size={14} color={color.$text3} />
            <Text flex={1} fontFamily="$body" fontSize={12.5} color="$text2">
              {p.notice}
            </Text>
          </View>
        ) : null}
        {p.rows.map((row, i) => (
          <Row
            key={row.channelId}
            row={row}
            first={i === 0}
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
              ? t("together:chat.inbox.emptyCoach")
              : p.filter === "unread"
                ? t("together:chat.inbox.caughtUp")
                : t("together:chat.inbox.noMatch")}
          </Text>
        ) : null}
      </KeyboardAwareScroll>
    </ScreenShell>
  );
}
