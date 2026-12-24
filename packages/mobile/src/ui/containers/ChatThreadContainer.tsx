import { useMemo, useState } from "react";
import { Alert, Keyboard } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams, useRouter } from "expo-router";
import { trainPlanRoute } from "@/ui/navigation/trainPlan";
import { useForm } from "react-hook-form";

import type { ChatLink } from "@/domain/models/chat";
import {
  composerAccess,
  clientWeekLabel,
  firstNameOf,
  messagePrompt,
  partyName,
  quickTextReplies,
  withQuickReply,
} from "@/domain/services/chat.service";
import { useUserMode } from "@/state/user-mode";
import {
  chatComposerResolver,
  EMPTY_COMPOSER,
  type ChatComposerValues,
} from "@/ui/forms/chatForms";
import { useChatThread } from "@/ui/hooks/useChat";
import type { ChatStatus } from "@/ui/hooks/useChatSession";
import { useCoachFormsLibrary } from "@/ui/hooks/useCoachForms";
import { pickFormPhotoAsset } from "@/ui/hooks/formPhotoPicker";
import { compressImageForUpload } from "@/shared/utils/uploadImage";
import { useNutritionPlans } from "@/ui/hooks/useNutritionPlans";
import { useWorkouts } from "@/ui/hooks/useWorkouts";
import {
  ChatLinkPickerPresenter,
  type LinkPickerSection,
} from "@/ui/presenters/chat/ChatLinkPickerPresenter";
import {
  ChatThreadPresenter,
  type TranslationOffer,
} from "@/ui/presenters/chat/ChatThreadPresenter";
import { TranslationConsentSheet } from "@/ui/presenters/translation/TranslationConsentSheet";
import { useTranslationAgreement } from "@/ui/hooks/useTranslationAgreement";
import type { TranslationConsent } from "@/domain/models/translationConsent";
import {
  calledBy,
  canTurnOn,
  shouldAsk,
  showsNotTranslated,
} from "@/domain/services/translationConsent.service";
import { ChatTranslationSheet } from "@/ui/presenters/chat/ChatTranslationSheet";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";

/** Chat photos: the same size and quality as form photos (`readFormPhoto`). */
const CHAT_PHOTO_MAX_EDGE = 1600;
const CHAT_PHOTO_JPEG_QUALITY = 0.8;

/** The line above a thread for a connection state (null when fine). */
export function threadNotice(status: ChatStatus): string | null {
  switch (status) {
    case "offline":
      return t("together:chat.offline");
    case "not_configured":
      return t("together:chat.notReady");
    case "error":
      return t("together:chat.reconnecting");
    default:
      return null;
  }
}

/** Where a link opens, for the coach and for the athlete. */
export function linkRoute(
  link: ChatLink,
  role: "coach" | "athlete",
): { pathname: string; params?: Record<string, string> } {
  if (role === "coach") {
    if (link.kind === "workout") {
      return { pathname: "/(app)/workouts/[id]", params: { id: link.id } };
    }
    if (link.kind === "form") {
      return { pathname: "/(app)/coach-forms/[id]", params: { id: link.id } };
    }
    return { pathname: "/(app)/(tabs)/library" };
  }
  if (link.kind === "workout") return { pathname: "/(app)/(tabs)/train" };
  if (link.kind === "meal_plan") return { pathname: "/(app)/(tabs)/fuel" };
  // Forms are on Train › Plan (PER-242: the Coach tab before).
  return { pathname: trainPlanRoute() };
}

/** The coach's workouts, meal plans and forms, for the link picker. */
function useLinkSections(enabled: boolean): LinkPickerSection[] {
  const t = useT();
  const workouts = useWorkouts({ autoRefresh: false });
  const plans = useNutritionPlans(enabled);
  const forms = useCoachFormsLibrary({ enabled });
  return useMemo(
    () => [
      {
        kind: "workout",
        title: t("together:chat.picker.workouts"),
        items: workouts.mine.workouts.map((w) => ({ id: w.id, title: w.name })),
      },
      {
        kind: "meal_plan",
        title: t("together:chat.picker.plans"),
        items: plans.cache.mine
          .filter((p) => !p.archivedAt)
          .map((p) => ({ id: p.id, title: p.name })),
      },
      {
        kind: "form",
        title: t("together:chat.picker.forms"),
        items: (forms.data?.forms ?? [])
          .filter((f) => !f.archivedAt)
          .map((f) => ({ id: f.id, title: f.title })),
      },
    ],
    [workouts.mine.workouts, plans.cache.mine, forms.data, t],
  );
}

/**
 * <ChatThreadContainer> — one conversation (C6d, C3.6b, athlete Coach tab;
 * PER-136). `channelId` is a Stream channel id, or `client-<clientId>` from a
 * coach's message push. `back` names where it was opened from; `from=client`
 * (opened inside the client) hides the "week" button that would open it
 * again. The composer is a react-hook-form (TypeBox schema).
 *
 * Coach quick replies (C6d, PER-192): "Moved it for you" and "See you then"
 * fill the message box (in front of anything typed) and focus it; nothing
 * sends until Send. "Send a workout" opens the picker with workouts only.
 */
export function ChatThreadContainer() {
  const t = useT();
  const router = useRouter();
  const params = useLocalSearchParams<{
    channelId: string;
    back?: string;
    from?: string;
  }>();
  const role = useUserMode((s) => (s.mode === "coach" ? "coach" : "athlete"));
  const chat = useChatThread(params.channelId ?? "");
  /**
   * The link picker: every kind (Attach), or workouts only (quick reply).
   * The mode only changes when the sheet opens, so a closing sheet keeps its
   * title and sections while it slides away.
   */
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerMode, setPickerMode] = useState<"all" | "workout">("all");
  const openPicker = (mode: "all" | "workout") => {
    setPickerMode(mode);
    setPickerOpen(true);
  };
  const [focusToken, setFocusToken] = useState(0);
  const sections = useLinkSections(role === "coach");

  const form = useForm<ChatComposerValues>({
    resolver: chatComposerResolver,
    defaultValues: EMPTY_COMPOSER,
  });
  const values = form.watch();

  /**
   * M3: the translated message whose options are open. It stays set while the
   * sheet slides away, so the sheet keeps its text.
   */
  const [optionsFor, setOptionsFor] = useState<string | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const { byId, toggleOriginal, tryAgain, report } = chat.translations;
  const chosen = optionsFor ? byId.get(optionsFor) : undefined;
  const chosenLine = chosen?.kind === "translated" ? chosen : null;

  const thread = chat.thread;
  const name = thread
    ? partyName(
        thread.otherParty,
        role === "coach"
          ? t("together:chat.yourClient")
          : t("together:chat.yourCoach"),
      )
    : role === "coach"
      ? t("together:chat.yourClient")
      : t("together:chat.yourCoach");
  const access = composerAccess(thread);

  const submit = form.handleSubmit((v) => {
    const queued = chat.send(v);
    if (queued.ok) {
      form.reset(EMPTY_COMPOSER);
      return;
    }
    form.setError("text", {
      message:
        queued.error === "read_only"
          ? (access.notice ?? t("together:chat.readOnly"))
          : t("together:chat.error.empty"),
    });
  });

  const addPhoto = async () => {
    const photo = await pickFormPhotoAsset();
    if (!photo) return;
    // PER-163: attach the compressed JPEG (≤ 800 KB, long edge ≤ 1600, never
    // upscaled: the picker's size is passed through), not the camera original,
    // so the queued upload to Stream is small.
    try {
      const jpeg = await compressImageForUpload(photo, {
        maxEdge: CHAT_PHOTO_MAX_EDGE,
        quality: CHAT_PHOTO_JPEG_QUALITY,
      });
      form.setValue("imageUri", jpeg.uri, { shouldValidate: false });
    } catch (err) {
      // The message names the failing step (`probe`/`encode`/`read`, see
      // UploadImageStepError); the picked photo's URI and size say what the
      // picker handed over (e.g. a huge camera original).
      console.warn(
        "[ChatThread] photo failed:",
        err instanceof Error ? err.message : err,
        { uri: photo.uri, width: photo.width, height: photo.height },
      );
      Alert.alert(t("somethingWentWrong"), t("together:chat.error.photo"));
    }
  };

  const onAttach = () => {
    if (role !== "coach") {
      void addPhoto();
      return;
    }
    Alert.alert(t("together:chat.attachTitle"), undefined, [
      { text: t("together:chat.photo"), onPress: () => void addPhoto() },
      {
        text: t("together:chat.attachLink"),
        onPress: () => openPicker("all"),
      },
      { text: t("cancel"), style: "cancel" },
    ]);
  };

  const reportTranslation = async (id: string) => {
    Alert.alert(
      (await report(id))
        ? t("together:partners.done.reported")
        : t("somethingWentWrong"),
    );
  };

  const copyChosen = async () => {
    if (!chosenLine) return;
    const original = chat.messages.find((m) => m.id === optionsFor)?.text;
    try {
      await Clipboard.setStringAsync(
        chosenLine.showsOriginal ? (original ?? "") : chosenLine.text,
      );
    } catch {
      Alert.alert(t("somethingWentWrong"));
    }
  };

  // PER-246 (H1, H5, H9). A thread that has ended has no agreement to give.
  const agreement = useTranslationAgreement("chat");
  const openAgreement = (c: TranslationConsent) => {
    Keyboard.dismiss();
    agreement.open(c);
  };
  const consent = access.canSend ? chat.consent : null;
  const translationOffer: TranslationOffer | null = shouldAsk(consent)
    ? {
        kind: "ask",
        title: t(
          `account:translationConsent.prompt.writes.${consent.other.language}`,
          { name: calledBy(consent, t("together:chat.yourCoach")) },
        ),
        onTurnOn: () => openAgreement(consent),
        onNotNow: () => agreement.notNow(consent),
      }
    : canTurnOn(consent)
      ? { kind: "off", onTurnOn: () => openAgreement(consent) }
      : showsNotTranslated(consent)
        ? { kind: "client_off" }
        : null;
  const quickReplies =
    role === "coach" && access.canSend
      ? [
          ...quickTextReplies().map((reply, i) => ({
            label: reply,
            testID: `chat-quick-reply-${i}`,
            onPress: () => {
              form.setValue(
                "text",
                withQuickReply(form.getValues("text"), reply),
              );
              if (form.formState.errors.text) form.clearErrors("text");
              setFocusToken((n) => n + 1);
            },
          })),
          {
            label: t("together:chat.quick.workout"),
            testID: "chat-quick-workout",
            onPress: () => openPicker("workout"),
          },
        ]
      : [];

  return (
    <>
      <ChatThreadPresenter
        backLabel={
          params.back || (role === "coach" ? t("messages") : t("tabs.coach"))
        }
        onBack={() => router.back()}
        action={
          role === "coach" && thread && params.from !== "client"
            ? {
                label: clientWeekLabel(thread.otherParty),
                onPress: () =>
                  router.push({
                    pathname: "/(app)/clients/[id]",
                    params: { id: thread.otherParty.id, name },
                  } as never),
              }
            : null
        }
        role={role}
        myId={chat.userId ?? ""}
        items={chat.items}
        isLoading={chat.isLoading}
        connectionNote={
          // M5: only where there are translations to say it about.
          chat.status === "offline" && byId.size > 0
            ? t("together:chat.translation.offline")
            : threadNotice(chat.status)
        }
        readOnlyNote={access.notice}
        composer={{
          text: values.text,
          placeholder: messagePrompt(thread?.otherParty, role),
          link: values.link,
          imageUri: values.imageUri,
          error: form.formState.errors.text?.message ?? null,
          focusToken,
          onChangeText: (text) => {
            form.setValue("text", text);
            if (form.formState.errors.text) form.clearErrors("text");
          },
          onAttach,
          onRemoveLink: () => form.setValue("link", null),
          onRemoveImage: () => form.setValue("imageUri", null),
          onSend: () => void submit(),
        }}
        onRetry={chat.retry}
        onDiscard={chat.discard}
        onOpenLink={(link) => router.push(linkRoute(link, role) as never)}
        quickReplies={quickReplies}
        translationOffer={translationOffer}
        translations={{
          byId,
          onToggleOriginal: toggleOriginal,
          onTryAgain: (id) => void tryAgain(id),
          onOptions: (id) => {
            Keyboard.dismiss();
            setOptionsFor(id);
            setOptionsOpen(true);
          },
        }}
      />
      <ChatLinkPickerPresenter
        visible={pickerOpen}
        title={
          pickerMode === "workout"
            ? t("together:chat.quick.workout")
            : undefined
        }
        sections={
          pickerMode === "workout"
            ? sections.filter((s) => s.kind === "workout")
            : sections
        }
        onClose={() => setPickerOpen(false)}
        onPick={(link) => {
          form.setValue("link", link);
          setPickerOpen(false);
        }}
      />
      <ChatTranslationSheet
        visible={optionsOpen && chosenLine !== null}
        from={chosenLine?.from ?? null}
        name={
          thread?.otherParty.name?.trim()
            ? firstNameOf(thread.otherParty.name)
            : null
        }
        showsOriginal={chosenLine?.showsOriginal ?? false}
        onClose={() => setOptionsOpen(false)}
        onToggleOriginal={() => {
          setOptionsOpen(false);
          if (optionsFor) toggleOriginal(optionsFor);
        }}
        onCopy={() => {
          setOptionsOpen(false);
          void copyChosen();
        }}
        onReport={() => {
          setOptionsOpen(false);
          if (optionsFor) void reportTranslation(optionsFor);
        }}
      />
      <TranslationConsentSheet {...agreement.sheet} />
    </>
  );
}
