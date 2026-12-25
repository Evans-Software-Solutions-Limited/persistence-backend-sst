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
  IconCheck,
  IconWifiOff,
  IconX,
} from "@/ui/components/icons";
import { usePalette } from "@/ui/theme/ColourMode";
import { tint } from "@/ui/theme/tint";
import {
  NotTranslatedLine,
  TranslationLine,
} from "@/ui/components/translation/TranslationLine";
import {
  TranslationOffLine,
  TranslationPrompt,
} from "@/ui/components/translation/TranslationPrompt";
import type { ChatLink } from "@/domain/models/chat";
import {
  isPrivateLink,
  workoutLine,
  type ExerciseNameOf,
} from "@/domain/services/chatLink.service";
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
 * coach, cyan for the athlete), and filled with it once there is something
 * to send (C15d). The coach also gets a row of quick replies
 * above the composer. The canvas draws no athlete thread, so the athlete's
 * own bubbles stay in the athlete accent (cyan).
 *
 * PER-246 (M1–M5): a message from someone who writes in another language has
 * a quiet line under its text: "Translated from German · Show original", or
 * "Couldn’t translate yet · Try again" under the original. Holding a
 * translated bubble opens its options. A message with no translation has no
 * line and looks as it always has.
 *
 * PER-262 (C14i, C14j, C15): the athlete has two buttons above the box, "Ask
 * about a workout" and "Share a workout". A workout from either, and a
 * coach's changed one, shows a card with what it's about; `linkAction` puts
 * the one thing to do with it under the message.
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
  /** C15k: the note is about a message waiting to send (amber). */
  connectionWaiting?: boolean;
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
  onOpenLink(link: ChatLink, messageId: string): void;
  /** The button on a workout someone sent, or null (PER-262). */
  linkAction?(
    link: ChatLink,
    messageId: string,
  ): { label: string; onPress(): void } | null;
  /** Exercise names in the reader's language. */
  exerciseNameOf?: ExerciseNameOf;
  /** C15a: the athlete's two workout buttons. Null hides them. */
  workoutActions?: { onAsk(): void; onShare(): void } | null;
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
  /**
   * PER-246 (H1, H5, H9): the client is offered translation, has said no, or
   * the coach is told the client hasn't turned it on. Null: none of these.
   */
  translationOffer?: TranslationOffer | null;
};

export type TranslationOffer =
  | {
      kind: "ask";
      title: string;
      onTurnOn(): void;
      onNotNow(): void;
    }
  | { kind: "off"; onTurnOn(): void }
  | { kind: "client_off" };

export type QuickReply = {
  label: string;
  onPress(): void;
  testID: string;
};

const LINK_ICON = {
  workout: IconDumbbell,
  meal_plan: IconApple,
  form: IconClipboard,
  finished_workout: IconDumbbell,
} as const;

const NO_NAMES: ExerciseNameOf = () => null;

/** Icon, name and what it's about (C14i, C15e): on a message or the draft. */
function WorkoutSummary(p: {
  link: ChatLink;
  line: string;
  tile: string;
  icon: string;
  ink: string;
  /** How strong the second line is. */
  faint?: number;
}) {
  return (
    <View flexDirection="row" alignItems="center" gap={10} flexShrink={1}>
      <View
        width={38}
        height={38}
        borderRadius={11}
        backgroundColor={p.tile}
        alignItems="center"
        justifyContent="center"
      >
        <IconDumbbell size={18} color={p.icon} />
      </View>
      <View flexShrink={1}>
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={14.5}
          lineHeight={19}
          color={p.ink}
        >
          {p.link.title}
        </Text>
        <Text
          fontFamily="$body"
          fontSize={12.5}
          lineHeight={17}
          color={p.ink}
          opacity={p.faint ?? 0.85}
        >
          {p.line}
        </Text>
      </View>
    </View>
  );
}

function WorkoutCard(p: {
  link: ChatLink;
  own: boolean;
  role: "coach" | "athlete";
  nameOf: ExerciseNameOf;
  onPress(): void;
}) {
  const { color, line: veil, pick } = usePalette();
  const line =
    workoutLine(p.link, p.role, p.nameOf) ?? linkKindLabel(p.link.kind);
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="link"
      accessibilityLabel={`${p.link.title}. ${line}`}
      hitSlop={4}
      testID={`chat-link-${p.link.kind}-${p.link.id}`}
    >
      <WorkoutSummary
        link={p.link}
        faint={p.own ? pick(0.85, 1) : 0.85}
        line={line}
        tile={p.own ? tint(color.$primaryInk, 0.14) : veil(0.07)}
        icon={
          !p.own
            ? color.$accentTrainerBright
            : p.role === "coach"
              ? color.$accentTrainerInk
              : color.$primaryInk
        }
        ink={
          !p.own
            ? "$text"
            : p.role === "coach"
              ? "$accentTrainerInk"
              : "$primaryInk"
        }
      />
    </Pressable>
  );
}

function LinkCard(p: { link: ChatLink; own: boolean; onPress(): void }) {
  const { color, pick } = usePalette();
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
          backgroundColor={p.own ? tint(color.$shadow, 0.12) : "$surface3"}
          alignItems="center"
          justifyContent="center"
        >
          <Icon
            size={16}
            color={p.own ? color.$accentTrainerInk : color.$accentTrainerText}
          />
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
            // Fainter would be too hard to read on light's fills.
            opacity={pick(0.8, 1)}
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

function Bubble(p: {
  item: TimelineItem;
  own: boolean;
  role: "coach" | "athlete";
  onRetry(): void;
  onDiscard(): void;
  onOpenLink(link: ChatLink): void;
  linkAction: ChatThreadPresenterProps["linkAction"];
  nameOf: ExerciseNameOf;
  translation: MessageTranslation | null;
  onToggleOriginal(): void;
  onTryAgain(): void;
  onOptions(): void;
}) {
  const t = useT();
  const { color, edge, pick } = usePalette();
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
  const ownEdge = p.role === "coach" ? "$accentTrainerEdge" : "$primaryEdge";
  const ownInk = p.role === "coach" ? "$accentTrainerInk" : "$primaryInk";
  const otherBg = "$surface2";
  // Light fades an unsent bubble's fill, not its words, so they stay readable.
  const unsent = p.item.status !== "sent";
  const fadedBg = pick(ownBg, tint(color[ownBg], 0.75));
  const failed = p.item.status === "failed";
  const translated =
    p.translation?.kind === "translated" ? p.translation : null;
  const showsOriginal = translated?.showsOriginal === true;
  const text = translated && !showsOriginal ? translated.text : message.text;
  // What the athlete sent, or the coach changed. A coach's plain "Send a
  // workout" keeps its own card.
  const fromAthlete = p.own === (p.role === "athlete");
  const isWorkoutCard = (link: ChatLink) =>
    link.kind === "finished_workout" ||
    (link.kind === "workout" && (fromAthlete || isPrivateLink(link)));
  const actions = p.own
    ? []
    : message.attachments.flatMap((a) => {
        const action =
          a.type === "link" ? p.linkAction?.(a.link, message.id) : null;
        return action ? [action] : [];
      });
  const bubble = (
    <View
      paddingVertical={10}
      paddingHorizontal={14}
      borderRadius={18}
      borderBottomRightRadius={p.own ? 6 : 18}
      borderBottomLeftRadius={p.own ? 18 : 6}
      backgroundColor={p.own ? (unsent ? fadedBg : ownBg) : otherBg}
      outlineWidth={1}
      outlineColor={p.own ? ownEdge : "transparent"}
      outlineOffset={-1}
      testID={`chat-bubble-${message.id}`}
      opacity={unsent ? pick(0.75, 1) : 1}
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
        ) : isWorkoutCard(a.link) ? (
          <WorkoutCard
            key={`link-${i}`}
            link={a.link}
            own={p.own}
            role={p.role}
            nameOf={p.nameOf}
            onPress={() => p.onOpenLink(a.link)}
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
      {p.translation?.kind === "off" ? (
        <NotTranslatedLine ruled testID={`chat-not-translated-${message.id}`} />
      ) : p.translation ? (
        <TranslationLine
          ruled
          testID={`chat-translation-${message.id}`}
          actionTestID={`chat-translation-action-${message.id}`}
          line={p.translation}
          onToggleOriginal={p.onToggleOriginal}
          onTryAgain={p.onTryAgain}
          onOptions={p.onOptions}
        />
      ) : null}
      {actions.map((action) => (
        <Pressable
          key={action.label}
          onPress={action.onPress}
          accessibilityRole="button"
          testID={`chat-link-action-${message.id}`}
        >
          <View
            minHeight={46}
            paddingHorizontal={16}
            paddingVertical={8}
            borderRadius={14}
            backgroundColor={ownBg}
            outlineWidth={1}
            outlineColor={ownEdge}
            outlineOffset={-1}
            alignItems="center"
            justifyContent="center"
          >
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={15}
              color={ownInk}
              textAlign="center"
            >
              {action.label}
            </Text>
          </View>
        </Pressable>
      ))}
      <Text
        fontFamily="$mono"
        fontSize={10}
        opacity={p.own ? pick(0.65, 1) : 0.65}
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
            borderColor={showsOriginal ? edge("primary", 0.45) : "transparent"}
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
              color="$accentTrainerText"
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
              color="$errorText"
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
  const { color } = usePalette();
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
        <IconX size={14} color={color.$text3} />
      </Pressable>
    </View>
  );
}

/** C15d, C14j: the workout waiting above the box, with its own remove. */
function DraftWorkout(p: {
  link: ChatLink;
  role: "coach" | "athlete";
  nameOf: ExerciseNameOf;
  onRemove(): void;
}) {
  const t = useT();
  const { color, wash } = usePalette();
  const coach = p.role === "coach";
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={8}
      testID="chat-draft-link"
    >
      <View flex={1}>
        <WorkoutSummary
          link={p.link}
          line={
            workoutLine(p.link, p.role, p.nameOf) ?? linkKindLabel(p.link.kind)
          }
          tile={coach ? wash("accentTrainer", 0.14) : wash("primary", 0.12)}
          icon={coach ? color.$accentTrainerText : color.$primaryText}
          ink="$text"
        />
      </View>
      <Pressable
        onPress={p.onRemove}
        accessibilityRole="button"
        accessibilityLabel={t("together:chat.workout.remove")}
        testID="chat-draft-link-remove"
      >
        <View
          width={44}
          height={44}
          borderRadius={9999}
          borderWidth={1}
          borderColor="$border2"
          backgroundColor="$surface"
          alignItems="center"
          justifyContent="center"
        >
          <IconX size={16} color={color.$text2} />
        </View>
      </Pressable>
    </View>
  );
}

function WorkoutAction(p: {
  icon: typeof IconDumbbell;
  label: string;
  onPress(): void;
  testID: string;
}) {
  const { color } = usePalette();
  const Icon = p.icon;
  return (
    <Pressable onPress={p.onPress} accessibilityRole="button" testID={p.testID}>
      <View
        flexDirection="row"
        minHeight={44}
        paddingHorizontal={13}
        gap={6}
        borderRadius={9999}
        borderWidth={1}
        borderColor="$border2"
        backgroundColor="$surface"
        alignItems="center"
        justifyContent="center"
      >
        <Icon size={16} color={color.$primaryText} />
        <Text fontFamily="$body" fontWeight="600" fontSize={13} color="$text2">
          {p.label}
        </Text>
      </View>
    </Pressable>
  );
}

export function ChatThreadPresenter(p: ChatThreadPresenterProps) {
  const t = useT();
  const { color, pick, wash } = usePalette();
  const noteColor = pick("#FDE68A", color.$warningText);
  const nameOf = p.exerciseNameOf ?? NO_NAMES;
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollViewInstance>(null);
  const input = useRef<TextInputInstance>(null);
  const c = p.composer;
  const draftWorkout =
    c.link && (p.role === "athlete" || isPrivateLink(c.link)) ? c.link : null;
  const draftLink = draftWorkout ? null : c.link;
  const waiting = p.connectionWaiting === true;
  const lines = p.translations;
  const offer = p.translationOffer ?? null;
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
            marginTop={waiting ? 12 : 0}
            marginHorizontal={20}
            paddingVertical={waiting ? 11 : 8}
            paddingHorizontal={12}
            borderRadius={12}
            backgroundColor={waiting ? wash("warning", 0.1) : "$surface"}
            accessibilityLiveRegion={waiting ? "polite" : undefined}
            testID="chat-thread-connection"
          >
            <IconWifiOff size={14} color={waiting ? noteColor : color.$text3} />
            <Text
              flex={1}
              fontFamily="$body"
              fontSize={waiting ? 13.5 : 12}
              color={waiting ? noteColor : "$text2"}
            >
              {p.connectionNote}
            </Text>
          </View>
        ) : null}
        {offer?.kind === "ask" ? (
          <TranslationPrompt
            title={offer.title}
            body={t("account:translationConsent.prompt.body")}
            onTurnOn={offer.onTurnOn}
            onNotNow={offer.onNotNow}
          />
        ) : null}
        {offer?.kind === "client_off" ? (
          <Text
            fontFamily="$body"
            fontSize={12}
            lineHeight={17}
            color="$text3"
            textAlign="center"
            paddingHorizontal={20}
            paddingBottom={8}
            testID="chat-translation-client-off"
          >
            {t("together:chat.translation.notOn")}
          </Text>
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
              onOpenLink={(link) => p.onOpenLink(link, item.message.id)}
              linkAction={p.linkAction}
              nameOf={nameOf}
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
            {offer?.kind === "off" ? (
              <TranslationOffLine onTurnOn={offer.onTurnOn} />
            ) : null}
            {p.workoutActions ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{
                  gap: 8,
                  paddingHorizontal: 16,
                  paddingBottom: 8,
                }}
                testID="chat-workout-actions"
              >
                <WorkoutAction
                  icon={IconDumbbell}
                  label={t("together:chat.workout.ask")}
                  onPress={p.workoutActions.onAsk}
                  testID="chat-ask-workout"
                />
                <WorkoutAction
                  icon={IconCheck}
                  label={t("together:chat.workout.share")}
                  onPress={p.workoutActions.onShare}
                  testID="chat-share-workout"
                />
              </ScrollView>
            ) : null}
            {p.quickReplies && p.quickReplies.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{
                  gap: 8,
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
                      minHeight={44}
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
              {draftWorkout ? (
                <DraftWorkout
                  link={draftWorkout}
                  role={p.role}
                  nameOf={nameOf}
                  onRemove={c.onRemoveLink}
                />
              ) : null}
              {draftLink || c.imageUri ? (
                <View flexDirection="row" gap={8} flexWrap="wrap">
                  {c.imageUri ? (
                    <Attachment
                      label={t("together:chat.photo")}
                      onRemove={c.onRemoveImage}
                      testID="chat-draft-photo"
                    />
                  ) : null}
                  {draftLink ? (
                    <Attachment
                      label={`${linkKindLabel(draftLink.kind)} · ${draftLink.title}`}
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
                  color="$errorText"
                  testID="chat-composer-error"
                >
                  {c.error}
                </Text>
              ) : null}
              <View flexDirection="row" alignItems="flex-end" gap={8}>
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
                    <IconPlus size={18} color={color.$text} />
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
                    placeholderTextColor={color.$text3}
                    accessibilityLabel={c.placeholder}
                    multiline
                    style={{
                      color: color.$text,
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
                    backgroundColor={
                      !canSend
                        ? "$border"
                        : p.role === "coach"
                          ? "$accentTrainer"
                          : "$primary"
                    }
                    borderWidth={canSend ? 0 : 1}
                    borderColor="$border2"
                    outlineWidth={1}
                    outlineColor={
                      !canSend
                        ? "transparent"
                        : p.role === "coach"
                          ? "$accentTrainerEdge"
                          : "$primaryEdge"
                    }
                    outlineOffset={-1}
                    alignItems="center"
                    justifyContent="center"
                    opacity={canSend ? 1 : 0.4}
                    testID={`chat-send-${p.role}`}
                  >
                    <IconSend
                      size={18}
                      color={
                        p.role === "coach"
                          ? canSend
                            ? color.$accentTrainerInk
                            : color.$accentTrainerBright
                          : canSend
                            ? color.$primaryInk
                            : color.$primaryBright
                      }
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
