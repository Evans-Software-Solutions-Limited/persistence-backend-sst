import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { showPopUp } from "@/ui/components/foundation";
import { trainPlanRoute } from "@/ui/navigation/trainPlan";
import { useForm } from "react-hook-form";

import type { ChatLink } from "@/domain/models/chat";
import type { MyCoach } from "@/domain/models/myCoaching";
import {
  composerAccess,
  clientWeekLabel,
  firstNameOf,
  messagePrompt,
  partyName,
  quickTextReplies,
  withQuickReply,
  workoutQuestionReplies,
} from "@/domain/services/chat.service";
import {
  startedReply,
  withoutStartedReply,
  workoutQuestion,
} from "@/domain/services/chatLink.service";
import {
  currentWorkoutId,
  workoutLink,
  type CoachWorkout,
} from "@/domain/services/askAboutWorkout.service";
import { changedWorkoutLink } from "@/domain/services/clientWorkoutReply.service";
import { dayKey } from "@/domain/services/youPage";
import { remoteWorkout } from "@/application/queries/youRemote";
import { useClientWorkoutEdit } from "@/state/client-workout-edit";
import { useUserMode } from "@/state/user-mode";
import {
  chatComposerResolver,
  EMPTY_COMPOSER,
  type ChatComposerValues,
} from "@/ui/forms/chatForms";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useChatThread } from "@/ui/hooks/useChat";
import { useCoachWorkouts } from "@/ui/hooks/useCoachWorkouts";
import { useExerciseNameOf } from "@/ui/hooks/useExerciseNameOf";
import { useMyCoaches } from "@/ui/hooks/useMyCoaches";
import { useOpenClientWorkout } from "@/ui/hooks/useOpenClientWorkout";
import { useYouRemote } from "@/ui/hooks/useYouRemote";
import {
  AskWorkoutContainer,
  type AskWorkoutMode,
} from "@/ui/containers/AskWorkoutContainer";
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

const NO_COACHES: MyCoach[] = [];
const NO_WORKOUTS: CoachWorkout[] = [];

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

/**
 * Where a link opens, for the coach and for the athlete. `mine`: the reader
 * sent it. A client's workouts open for the coach through
 * `useOpenClientWorkout` instead (PER-262).
 */
export function linkRoute(
  link: ChatLink,
  role: "coach" | "athlete",
  mine = false,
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
  if (link.kind === "finished_workout") {
    return {
      pathname: "/(app)/history-workout",
      params: { id: link.id, at: link.finished?.completedAt ?? "" },
    };
  }
  // PER-262: the athlete's own question, or the workout their coach changed.
  if (link.kind === "workout" && (mine || link.changes)) {
    return {
      pathname: "/(app)/workouts/[id]",
      params: { id: link.id, from: "chat" },
    };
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
 *
 * PER-262 (C14i, C14j, C15): an athlete asks their coach about a workout, or
 * shares a finished one, from two buttons above the box; `ask` is the workout
 * to start with (from the workout's own page). The coach opens it to change
 * it, and comes back to a reply already started. Nothing sends by itself.
 */
export function ChatThreadContainer() {
  const t = useT();
  const router = useRouter();
  const params = useLocalSearchParams<{
    channelId: string;
    back?: string;
    from?: string;
    ask?: string;
  }>();
  const { storage } = useAdapters();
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
  const exerciseNameOf = useExerciseNameOf();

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

  // The coach this thread is with, while they coach the athlete.
  const my = useMyCoaches({ enabled: role === "athlete" });
  const coach =
    role === "athlete" && access.canSend
      ? (my.coaches.find((c) => c.trainerId === thread?.otherParty.id) ?? null)
      : null;
  const plan = useCoachWorkouts(coach ? my.coaches : NO_COACHES);
  const coachPlan = (coach && plan.byCoach.get(coach.trainerId)) ?? NO_WORKOUTS;
  const [askMode, setAskMode] = useState<AskWorkoutMode>("ask");
  const [askOpen, setAskOpen] = useState(false);
  const [askNth, setAskNth] = useState(0);
  const openAsk = (mode: AskWorkoutMode) => {
    Keyboard.dismiss();
    setAskMode(mode);
    setAskNth((n) => n + 1);
    setAskOpen(true);
  };

  // C15h: opened from a workout's page, about the whole workout.
  const askedFor = useRef<string | null>(null);
  const askId = coach ? params.ask : undefined;
  useEffect(() => {
    if (!askId || !chat.userId || askedFor.current === askId) return;
    askedFor.current = askId;
    const planned = coachPlan.find((w) => w.id === askId);
    const saved = storage.getCachedWorkoutDetail(chat.userId, askId);
    const workoutName = saved?.workout.name ?? planned?.name;
    if (!workoutName) return;
    form.setValue(
      "link",
      workoutLink(
        {
          id: askId,
          name: workoutName,
          programme: planned?.programme ?? null,
        },
        null,
      ),
    );
  }, [askId, chat.userId, coachPlan, storage, form]);

  // C14j: back from changing the client's workout, with a reply started.
  const { openWorkout, openFinished } = useOpenClientWorkout();
  const visit = useRef<{
    key: string;
    answers: boolean;
    opened: string | null;
  } | null>(null);
  /** False once another screen is in front of the chat. */
  const inFront = useRef(true);
  useFocusEffect(
    useCallback(() => {
      inFront.current = true;
      const leave = () => {
        inFront.current = false;
      };
      if (!visit.current) return leave;
      const { key, answers, opened } = visit.current;
      visit.current = null;
      const saved = useClientWorkoutEdit.getState().takeResult(key);
      // Opened from the coach's own message, the save has already told the
      // client: a reply would tell them twice.
      if (!saved || !answers) return leave;
      const link = changedWorkoutLink(saved, opened);
      // A second save before sending replaces the reply the first one started.
      const now = form.getValues();
      form.setValue("link", link);
      form.setValue(
        "text",
        withQuickReply(
          withoutStartedReply(now.text, now.link),
          startedReply(link.title, link.changes ?? []),
        ),
      );
      form.clearErrors("text");
      return leave;
    }, [form]),
  );

  /** The client's words, in the language the coach reads them in. */
  const askFrom = (messageId: string, link: ChatLink) => {
    const line = byId.get(messageId);
    const message = chat.messages.find((m) => m.id === messageId);
    return {
      kind: "message" as const,
      text:
        line?.kind === "translated" && !line.showsOriginal
          ? line.text
          : (message?.text.trim() ?? ""),
      exerciseId: link.exercise?.id ?? null,
      exerciseName: link.exercise
        ? (exerciseNameOf(link.exercise.id) ?? link.exercise.name)
        : null,
    };
  };
  const openForCoach = (link: ChatLink, messageId: string, mine: boolean) => {
    if (!thread) return;
    const about = {
      clientId: thread.otherParty.id,
      clientName: thread.otherParty.name?.trim() || null,
      origin: "messages" as const,
      ask: mine ? null : askFrom(messageId, link),
    };
    const key =
      link.kind === "finished_workout"
        ? openFinished({ ...about, sessionId: link.id })
        : openWorkout({
            ...about,
            workoutId: link.id,
            workoutName: link.title,
          });
    visit.current = {
      key,
      answers: !mine,
      opened: link.finished ? link.finished.workoutId : link.id,
    };
  };

  // C15i: a finished workout this phone no longer has is read first; its page
  // has nothing to show without it.
  const remote = useYouRemote();
  const reading = useRef(false);
  const openFinishedOfMine = async (link: ChatLink) => {
    if (reading.current) return;
    reading.current = true;
    const has = () =>
      (chat.userId && storage.getTrainingLogEntry(chat.userId, link.id)) ||
      remoteWorkout(link.id);
    if (link.finished) {
      // A workout is filed under the day it started, which can be the day
      // before it ended. The minutes are rounded, so the end's day is next.
      const { completedAt, minutes } = link.finished;
      const started = new Date(Date.parse(completedAt) - minutes * 60_000);
      const days = new Set([
        dayKey(started.toISOString()),
        dayKey(completedAt),
      ]);
      for (const day of days) if (!has()) await remote.historyDay?.(day);
    }
    reading.current = false;
    // They went elsewhere while it was read.
    if (!inFront.current) return;
    if (has()) router.push(linkRoute(link, "athlete") as never);
    else showPopUp(t("somethingWentWrong"));
  };

  const onOpenLink = (link: ChatLink, messageId: string) => {
    const message = chat.items.find((i) => i.message.id === messageId)?.message;
    const mine = message?.userId === chat.userId;
    if (role === "athlete") {
      if (link.kind === "finished_workout") void openFinishedOfMine(link);
      else {
        const current =
          coach && link.kind === "workout" && (mine || link.changes)
            ? {
                ...link,
                id: currentWorkoutId(
                  { link, at: message?.createdAt ?? "" },
                  coach.trainerId,
                  chat.messages,
                  { workouts: coachPlan, readAt: plan.readAt },
                ),
              }
            : link;
        router.push(linkRoute(current, role, mine) as never);
      }
      return;
    }
    const isClients =
      link.kind === "finished_workout" ||
      (link.kind === "workout" && (!mine || !!link.changes));
    if (!isClients) router.push(linkRoute(link, role) as never);
    // Once coaching ends the coach can't open the client's workouts.
    else if (access.canSend) openForCoach(link, messageId, mine);
  };

  /**
   * The reply started after a save goes with its workout: without it, those
   * words would name the workout in the client's notification.
   */
  const setLink = (link: ChatLink | null) => {
    const now = form.getValues();
    form.setValue("text", withoutStartedReply(now.text, now.link));
    form.setValue("link", link);
  };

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
      showPopUp(t("somethingWentWrong"), t("together:chat.error.photo"));
    }
  };

  const onAttach = () => {
    if (role !== "coach") {
      void addPhoto();
      return;
    }
    showPopUp(t("together:chat.attachTitle"), undefined, [
      { text: t("together:chat.photo"), onPress: () => void addPhoto() },
      {
        text: t("together:chat.attachLink"),
        onPress: () => openPicker("all"),
      },
      { text: t("cancel"), style: "cancel" },
    ]);
  };

  const reportTranslation = async (id: string) => {
    showPopUp(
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
      showPopUp(t("somethingWentWrong"));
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
  // C14i: replies that fit when the client's latest message asks about a
  // workout. They give way to the workout once one is attached (C14j).
  const newest = chat.items[chat.items.length - 1]?.message;
  const asked =
    newest !== undefined &&
    newest.userId !== chat.userId &&
    workoutQuestion(newest) !== null;
  const quickReplies =
    role === "coach" && access.canSend && !values.link?.changes
      ? [
          ...(asked ? workoutQuestionReplies() : quickTextReplies()).map(
            (reply, i) => ({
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
            }),
          ),
          ...(asked
            ? []
            : [
                {
                  label: t("together:chat.quick.workout"),
                  testID: "chat-quick-workout",
                  onPress: () => openPicker("workout"),
                },
              ]),
        ]
      : [];
  const isWaiting =
    role === "athlete" &&
    chat.status === "offline" &&
    chat.items.some((i) => i.status === "pending");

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
          // C15k first; M5 only where there are translations to say it about.
          isWaiting
            ? t("together:chat.workout.offline")
            : chat.status === "offline" && byId.size > 0
              ? t("together:chat.translation.offline")
              : threadNotice(chat.status)
        }
        connectionWaiting={isWaiting}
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
          onRemoveLink: () => setLink(null),
          onRemoveImage: () => form.setValue("imageUri", null),
          onSend: () => void submit(),
        }}
        onRetry={chat.retry}
        onDiscard={chat.discard}
        onOpenLink={onOpenLink}
        linkAction={(link, messageId) => {
          if (link.kind !== "workout" || !access.canSend) return null;
          if (role === "coach")
            return {
              label: t("together:chat.workout.changeThis"),
              onPress: () => openForCoach(link, messageId, false),
            };
          return link.changes
            ? {
                label: t("together:chat.workout.open", { workout: link.title }),
                onPress: () => onOpenLink(link, messageId),
              }
            : null;
        }}
        exerciseNameOf={exerciseNameOf}
        workoutActions={
          coach && values.link === null
            ? { onAsk: () => openAsk("ask"), onShare: () => openAsk("share") }
            : null
        }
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
          setLink(link);
          setPickerOpen(false);
        }}
      />
      <AskWorkoutContainer
        key={`ask-${askNth}`}
        visible={askOpen}
        mode={askMode}
        coachName={coach?.name.trim() ? firstNameOf(coach.name) : null}
        workouts={coachPlan}
        isLoading={plan.isLoading}
        onClose={() => setAskOpen(false)}
        onPick={(link) => {
          form.setValue("link", link);
          if (form.formState.errors.text) form.clearErrors("text");
          setAskOpen(false);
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
