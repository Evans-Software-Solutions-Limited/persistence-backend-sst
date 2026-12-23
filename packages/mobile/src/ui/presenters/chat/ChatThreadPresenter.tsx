import { ScreenShell } from "@/ui/components/ScreenShell";
import { HeaderTextButton } from "@/ui/components/foundation/HeaderBar";
import { useEffect, useRef } from "react";
import {
  Pressable,
  ScrollView,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  type TextInputInstance,
} from "react-native";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { KeyboardAvoider } from "@/ui/components/foundation/KeyboardAvoider";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";

import {
  IconClipboard,
  IconDumbbell,
  IconApple,
  IconLanguage,
  IconPlus,
  IconSend,
  IconWifiOff,
  IconX,
} from "@/ui/components/icons";
import type { ChatLink } from "@/domain/models/chat";
import {
  clockTime,
  linkKindLabel,
  type TimelineItem,
  refusedText,
} from "@/domain/services/chat.service";
import type { MessageTranslation } from "@/ui/hooks/useChatTranslations";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";

/**
 * <ChatThreadPresenter> — one conversation (canvas C6d, C3.6b; PER-136).
 * Back to where it was opened from, the client's week a tap away (coach),
 * bubbles (own in violet for the coach, cyan for the athlete), photos and
 * link cards, read state, and the composer. Unsent messages show "Waiting
 * to send"; a refused one says why and offers Retry or Delete. A thread
 * whose coaching ended is read-only (C9d).
 *
 * C6d (PER-192 coach, PER-182 athlete): the other person's bubbles are
 * surface2, the composer's divider is inset 16px, and Send is the canvas's
 * round icon button, its glyph in the viewer's accent (violet for the
 * coach, cyan for the athlete). The coach also gets a row of quick replies
 * above the composer. The canvas draws no athlete thread, so the athlete's
 * own bubbles stay in the athlete accent (cyan).
 *
 * PER-246 (M1–M5): a message from someone who writes in another language has
 * a quiet line under its text: "Translated from German · Show original", or
 * "Couldn’t translate yet · Try again" under the original. Holding a
 * translated bubble opens its options. A message with no translation has no
 * line and looks as it always has.
 */
export type ChatThreadPresenterProps = {
  backLabel: string;
  onBack(): void;
  /** Coach: "Priya’s week" opens the client. */
  action: { label: string; onPress(): void } | null;
  role: "coach" | "athlete";
  myId: string;
  items: readonly TimelineItem[];
  isLoading: boolean;
  /** Offline / unavailable line, or null. */
  connectionNote: string | null;
  /** Read-only line (frozen thread); hides the composer. */
  readOnlyNote: string | null;
  composer: {
    text: string;
    placeholder: string;
    link: ChatLink | null;
    imageUri: string | null;
    error: string | null;
    /** A new value focuses the message box (after a quick reply). */
    focusToken?: number;
    onChangeText(text: string): void;
    onAttach(): void;
    onRemoveLink(): void;
    onRemoveImage(): void;
    onSend(): void;
  };
  onRetry(id: string): void;
  onDiscard(id: string): void;
  onOpenLink(link: ChatLink): void;
  /** C6d quick-reply chips above the composer (coach). Empty hides the row. */
  quickReplies?: readonly QuickReply[];
  /** PER-246: the lines under translated messages. Absent: there are none. */
  translations?: {
    byId: ReadonlyMap<string, MessageTranslation>;
    onToggleOriginal(id: string): void;
    onTryAgain(id: string): void;
    /** Long press on a translated message. */
    onOptions(id: string): void;
  };
};

export type QuickReply = {
  label: string;
  onPress(): void;
  testID: string;
};

const LINK_ICON = {
  workout: IconDumbbell,
  meal_plan: IconApple,
  form: IconClipboard,
} as const;

function LinkCard(p: { link: ChatLink; own: boolean; onPress(): void }) {
  const Icon = LINK_ICON[p.link.kind];
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="link"
      accessibilityLabel={`${linkKindLabel(p.link.kind)}: ${p.link.title}`}
      testID={`chat-link-${p.link.kind}-${p.link.id}`}
    >
      <View flexDirection="row" alignItems="center" gap={8}>
        <View
          width={30}
          height={30}
          borderRadius={8}
          backgroundColor={p.own ? "rgba(0,0,0,0.12)" : "$surface3"}
          alignItems="center"
          justifyContent="center"
        >
          <Icon size={16} color={p.own ? "#1E1B4B" : "#A78BFA"} />
        </View>
        <View flexShrink={1}>
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={13}
            color={p.own ? "$accentTrainerInk" : "$text"}
          >
            {p.link.title}
          </Text>
          <Text
            fontFamily="$body"
            fontSize={11}
            color={p.own ? "$accentTrainerInk" : "$text3"}
            opacity={0.8}
          >
            {linkKindLabel(p.link.kind)}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

function statusLine(item: TimelineItem): string {
  const time = clockTime(item.message.createdAt);
  if (item.status === "sending") return t("together:chat.sending");
  if (item.status === "pending") return t("together:chat.waiting");
  if (item.status === "failed")
    return item.outbox?.error
      ? refusedText(item.outbox.error)
      : t("together:chat.notSent");
  return item.read ? t("together:chat.read", { time }) : time;
}

/** M1, M2 and M4: the quiet line under a message's text. */
function TranslationLine(p: {
  id: string;
  translation: MessageTranslation;
  onToggleOriginal(): void;
  onTryAgain(): void;
  onOptions(): void;
}) {
  const t = useT();
  const line = p.translation;
  const failed = line.kind === "failed";
  const says = failed
    ? t("together:chat.translation.failed")
    : line.showsOriginal
      ? t(`together:chat.translation.original.${line.from ?? "other"}`)
      : t(`together:chat.translation.from.${line.from ?? "other"}`);
  const action = failed
    ? t("tryAgain")
    : line.showsOriginal
      ? t("together:chat.translation.showTranslation")
      : t("together:chat.translation.showOriginal");
  const asking = failed && line.asking;
  return (
    <View
      flexDirection="row"
      flexWrap="wrap"
      alignItems="center"
      columnGap={6}
      rowGap={2}
      minHeight={22}
      paddingTop={6}
      borderTopWidth={1}
      borderTopColor="rgba(255,255,255,0.07)"
      testID={`chat-translation-${p.id}`}
    >
      <IconLanguage size={13} color="#8A8A98" />
      <Text
        fontFamily="$body"
        fontWeight="500"
        fontSize={11.5}
        lineHeight={16}
        color="$text3"
      >
        {says}
      </Text>
      <Text
        fontFamily="$body"
        fontSize={11.5}
        lineHeight={16}
        color="$text3"
        opacity={0.5}
      >
        ·
      </Text>
      <Pressable
        onPress={failed ? p.onTryAgain : p.onToggleOriginal}
        disabled={asking}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityState={{ disabled: asking }}
        // Long press has no screen reader gesture of its own.
        accessibilityActions={
          failed
            ? undefined
            : [
                {
                  name: "options",
                  label: t("together:chat.translation.options"),
                },
              ]
        }
        onAccessibilityAction={
          failed
            ? undefined
            : (e) => {
                if (e.nativeEvent.actionName === "options") p.onOptions();
              }
        }
        testID={`chat-translation-action-${p.id}`}
      >
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={11.5}
          lineHeight={16}
          color="$primary"
          opacity={asking ? 0.5 : 1}
        >
          {action}
        </Text>
      </Pressable>
    </View>
  );
}

function Bubble(p: {
  item: TimelineItem;
  own: boolean;
  role: "coach" | "athlete";
  onRetry(): void;
  onDiscard(): void;
  onOpenLink(link: ChatLink): void;
  translation: MessageTranslation | null;
  onToggleOriginal(): void;
  onTryAgain(): void;
  onOptions(): void;
}) {
  const t = useT();
  const { message } = p.item;
  if (message.system) {
    return (
      <View
        alignSelf="center"
        paddingVertical={6}
        paddingHorizontal={12}
        borderRadius={9999}
        backgroundColor="$accentTrainerDim"
        marginVertical={4}
      >
        <Text
          fontFamily="$body"
          fontWeight="500"
          fontSize={11.5}
          color="$accentTrainerBright"
        >
          {message.text}
        </Text>
      </View>
    );
  }
  const ownBg = p.role === "coach" ? "$accentTrainer" : "$primary";
  const ownInk = p.role === "coach" ? "$accentTrainerInk" : "$primaryInk";
  const otherBg = "$surface2";
  const failed = p.item.status === "failed";
  const translated =
    p.translation?.kind === "translated" ? p.translation : null;
  const showsOriginal = translated?.showsOriginal === true;
  const text = translated && !showsOriginal ? translated.text : message.text;
  const bubble = (
    <View
      paddingVertical={10}
      paddingHorizontal={14}
      borderRadius={18}
      borderBottomRightRadius={p.own ? 6 : 18}
      borderBottomLeftRadius={p.own ? 18 : 6}
      backgroundColor={p.own ? ownBg : otherBg}
      testID={`chat-bubble-${message.id}`}
      opacity={p.item.status === "sent" ? 1 : 0.75}
      gap={8}
    >
      {message.attachments.map((a, i) =>
        a.type === "image" ? (
          <Image
            key={`img-${i}`}
            source={{ uri: a.url }}
            style={{ width: 200, height: 200, borderRadius: 12 }}
            contentFit="cover"
            accessibilityLabel={t("together:chat.photo")}
            testID={`chat-image-${message.id}`}
          />
        ) : (
          <LinkCard
            key={`link-${i}`}
            link={a.link}
            own={p.own}
            onPress={() => p.onOpenLink(a.link)}
          />
        ),
      )}
      {text ? (
        <Text
          fontFamily="$body"
          fontSize={14}
          lineHeight={20}
          color={p.own ? ownInk : "$text"}
        >
          {text}
        </Text>
      ) : null}
      {p.translation ? (
        <TranslationLine
          id={message.id}
          translation={p.translation}
          onToggleOriginal={p.onToggleOriginal}
          onTryAgain={p.onTryAgain}
          onOptions={p.onOptions}
        />
      ) : null}
      <Text
        fontFamily="$mono"
        fontSize={10}
        opacity={0.65}
        textAlign="right"
        color={p.own ? ownInk : "$text"}
        testID={`chat-status-${message.id}`}
      >
        {statusLine(p.item)}
      </Text>
    </View>
  );
  return (
    <View
      alignSelf={p.own ? "flex-end" : "flex-start"}
      maxWidth="78%"
      testID={`chat-message-${message.id}`}
    >
      {translated ? (
        // Not one element to a screen reader: the text, any link card and the
        // line's button inside stay reachable on their own.
        <Pressable
          accessible={false}
          onLongPress={p.onOptions}
          testID={`chat-translated-${message.id}`}
        >
          {/* M2: a dashed outline, 2px out, while the original shows. */}
          <View
            borderWidth={1.5}
            borderStyle="dashed"
            borderColor={
              showsOriginal ? "rgba(34,211,238,0.45)" : "transparent"
            }
            borderRadius={21.5}
            borderBottomLeftRadius={9.5}
            padding={2}
            margin={-3.5}
          >
            {bubble}
          </View>
        </Pressable>
      ) : (
        bubble
      )}
      {failed ? (
        <View
          flexDirection="row"
          gap={14}
          justifyContent="flex-end"
          marginTop={4}
        >
          <Pressable
            onPress={p.onRetry}
            accessibilityRole="button"
            testID={`chat-retry-${message.id}`}
          >
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={12}
              color="$accentTrainer"
            >
              {t("retry")}
            </Text>
          </Pressable>
          <Pressable
            onPress={p.onDiscard}
            accessibilityRole="button"
            testID={`chat-discard-${message.id}`}
          >
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={12}
              color="$error"
            >
              {t("delete")}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function Attachment(p: { label: string; onRemove(): void; testID: string }) {
  const t = useT();
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={6}
      height={30}
      paddingLeft={12}
      paddingRight={6}
      borderRadius={9999}
      borderWidth={1}
      borderColor="$border2"
      backgroundColor="$surface"
      testID={p.testID}
    >
      <Text fontFamily="$body" fontSize={12.5} color="$text2" numberOfLines={1}>
        {p.label}
      </Text>
      <Pressable
        onPress={p.onRemove}
        accessibilityRole="button"
        accessibilityLabel={t("together:chat.remove", { name: p.label })}
        hitSlop={8}
        testID={`${p.testID}-remove`}
      >
        <IconX size={14} color="#8A8A98" />
      </Pressable>
    </View>
  );
}

export function ChatThreadPresenter(p: ChatThreadPresenterProps) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollViewInstance>(null);
  const input = useRef<TextInputInstance>(null);
  const c = p.composer;
  const lines = p.translations;
  // A line that opens, swaps or arrives changes the height of an older
  // message: keep the reader's place unless they are at the newest one.
  const newest = p.items[p.items.length - 1]?.message.id ?? null;
  const shownNewest = useRef(newest);
  const atEnd = useRef(true);
  const onContentSizeChange = () => {
    const isNew = shownNewest.current !== newest;
    shownNewest.current = newest;
    if (lines?.byId.size && !isNew && !atEnd.current) return;
    scroll.current?.scrollToEnd({ animated: false });
  };
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    atEnd.current =
      contentOffset.y + layoutMeasurement.height >= contentSize.height - 40;
  };
  // Nothing to send: no text, photo or link waiting in the composer.
  const canSend =
    c.text.trim().length > 0 || c.imageUri !== null || c.link !== null;
  useEffect(() => {
    if (c.focusToken) input.current?.focus();
  }, [c.focusToken]);
  return (
    // The composer must sit right on the keyboard on both platforms. The
    // avoider pads the screen by the part of it the keyboard covers; the
    // negative offset lets the composer's bottom safe-area pad slide under
    // the keyboard (it is only there to clear the home indicator / nav bar,
    // which the keyboard already covers), so the input lands 10pt above it
    // instead of a home-indicator's height above it.
    <KeyboardAvoider
      style={{ flex: 1 }}
      keyboardVerticalOffset={-insets.bottom}
      testID="chat-thread-keyboard"
    >
      <ScreenShell
        template="pushed"
        title={t("messages")}
        onBack={p.onBack}
        backLabel={t("together:chat.backTo", { page: p.backLabel })}
        backTestID="chat-thread-back"
        action={
          p.action ? (
            <HeaderTextButton
              label={p.action.label}
              tone="trainer"
              onPress={p.action.onPress}
              testID="chat-thread-action"
            />
          ) : undefined
        }
        testID="chat-thread"
      >
        {p.connectionNote ? (
          <View
            flexDirection="row"
            alignItems="center"
            gap={8}
            marginHorizontal={20}
            paddingVertical={8}
            paddingHorizontal={12}
            borderRadius={12}
            backgroundColor="$surface"
            testID="chat-thread-connection"
          >
            <IconWifiOff size={14} color="#8A8A98" />
            <Text flex={1} fontFamily="$body" fontSize={12} color="$text2">
              {p.connectionNote}
            </Text>
          </View>
        ) : null}
        <ScrollView
          ref={scroll}
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingVertical: 14,
            gap: 8,
            flexGrow: 1,
            justifyContent: "flex-end",
          }}
          onContentSizeChange={onContentSizeChange}
          onScroll={onScroll}
          scrollEventThrottle={64}
          // The viewport shrinks as the keyboard rises (and as the composer
          // grows); keep the newest message in view instead of leaving it
          // under the composer, like every chat app does.
          onLayout={() => scroll.current?.scrollToEnd({ animated: false })}
          testID="chat-thread-messages"
        >
          {p.items.length === 0 ? (
            <Text
              alignSelf="center"
              fontFamily="$body"
              fontSize={13}
              color="$text3"
              testID="chat-thread-empty"
            >
              {p.isLoading
                ? t("together:chat.loading")
                : t("together:chat.empty")}
            </Text>
          ) : null}
          {p.items.map((item) => (
            <Bubble
              key={item.message.id}
              item={item}
              own={item.message.userId === p.myId}
              role={p.role}
              onRetry={() => p.onRetry(item.message.id)}
              onDiscard={() => p.onDiscard(item.message.id)}
              onOpenLink={p.onOpenLink}
              translation={lines?.byId.get(item.message.id) ?? null}
              onToggleOriginal={() => lines?.onToggleOriginal(item.message.id)}
              onTryAgain={() => lines?.onTryAgain(item.message.id)}
              onOptions={() => lines?.onOptions(item.message.id)}
            />
          ))}
        </ScrollView>
        {p.readOnlyNote ? (
          <View
            paddingHorizontal={20}
            paddingTop={12}
            paddingBottom={insets.bottom + 12}
            borderTopWidth={1}
            borderTopColor="$border2"
            testID="chat-thread-readonly"
          >
            <Text
              fontFamily="$body"
              fontSize={13}
              color="$text3"
              textAlign="center"
            >
              {p.readOnlyNote}
            </Text>
          </View>
        ) : (
          <View paddingBottom={insets.bottom + 10}>
            {p.quickReplies && p.quickReplies.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{
                  gap: 6,
                  paddingHorizontal: 16,
                  paddingBottom: 8,
                }}
                testID="chat-quick-replies"
              >
                {p.quickReplies.map((r) => (
                  <Pressable
                    key={r.testID}
                    onPress={r.onPress}
                    accessibilityRole="button"
                    testID={r.testID}
                  >
                    <View
                      height={30}
                      paddingHorizontal={13}
                      borderRadius={9999}
                      borderWidth={1}
                      borderColor="$border2"
                      backgroundColor="$surface"
                      alignItems="center"
                      justifyContent="center"
                    >
                      <Text
                        fontFamily="$body"
                        fontWeight="600"
                        fontSize={13}
                        color="$text2"
                      >
                        {r.label}
                      </Text>
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
            <View
              // C6d: the divider is inset 16px like the chips.
              marginHorizontal={16}
              paddingTop={10}
              borderTopWidth={1}
              borderTopColor="$border2"
              gap={8}
            >
              {c.link || c.imageUri ? (
                <View flexDirection="row" gap={8} flexWrap="wrap">
                  {c.imageUri ? (
                    <Attachment
                      label={t("together:chat.photo")}
                      onRemove={c.onRemoveImage}
                      testID="chat-draft-photo"
                    />
                  ) : null}
                  {c.link ? (
                    <Attachment
                      label={`${linkKindLabel(c.link.kind)} · ${c.link.title}`}
                      onRemove={c.onRemoveLink}
                      testID="chat-draft-link"
                    />
                  ) : null}
                </View>
              ) : null}
              {c.error ? (
                <Text
                  fontFamily="$body"
                  fontSize={12}
                  color="$error"
                  testID="chat-composer-error"
                >
                  {c.error}
                </Text>
              ) : null}
              <View flexDirection="row" alignItems="center" gap={8}>
                <Pressable
                  onPress={c.onAttach}
                  accessibilityRole="button"
                  accessibilityLabel={t("together:chat.attach")}
                  testID="chat-attach"
                >
                  <View
                    width={44}
                    height={44}
                    borderRadius={9999}
                    backgroundColor="$surface"
                    borderWidth={1}
                    borderColor="$border2"
                    alignItems="center"
                    justifyContent="center"
                  >
                    <IconPlus size={18} color="#F4F4F8" />
                  </View>
                </Pressable>
                <View
                  flex={1}
                  minHeight={44}
                  borderRadius={22}
                  backgroundColor="$surface"
                  borderWidth={1}
                  borderColor="$border2"
                  paddingHorizontal={16}
                  justifyContent="center"
                >
                  <TextInput
                    ref={input}
                    value={c.text}
                    onChangeText={c.onChangeText}
                    placeholder={c.placeholder}
                    placeholderTextColor="#8A8A98"
                    accessibilityLabel={c.placeholder}
                    multiline
                    style={{
                      color: "#F4F4F8",
                      fontSize: 14,
                      maxHeight: 120,
                      paddingVertical: 10,
                    }}
                    testID="chat-input"
                  />
                </View>
                <Pressable
                  onPress={c.onSend}
                  disabled={!canSend}
                  accessibilityRole="button"
                  accessibilityLabel={t("together:chat.send")}
                  accessibilityState={{ disabled: !canSend }}
                  testID="chat-send"
                >
                  <View
                    width={44}
                    height={44}
                    borderRadius={9999}
                    backgroundColor="rgba(255,255,255,0.06)"
                    borderWidth={1}
                    borderColor="$border2"
                    alignItems="center"
                    justifyContent="center"
                    opacity={canSend ? 1 : 0.4}
                    testID={`chat-send-${p.role}`}
                  >
                    <IconSend
                      size={18}
                      color={p.role === "coach" ? "#C4B5FD" : "#67E8F9"}
                    />
                  </View>
                </Pressable>
              </View>
            </View>
          </View>
        )}
      </ScreenShell>
    </KeyboardAvoider>
  );
}
