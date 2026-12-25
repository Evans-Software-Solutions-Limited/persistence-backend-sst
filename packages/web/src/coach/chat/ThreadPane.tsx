import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router";
import { useT } from "@/lib/useT";
import type { ChatChannel } from "../api/types";
import {
  clientWorkoutLink,
  finishedWorkoutLink,
  readSavedChange,
} from "../clients/workout/openClientWorkout";
import {
  COACH_NETWORK_MODE,
  coachKeys,
  useCoachApi,
} from "../hooks/coachQueries";
import { useExerciseNames } from "../library/queries";
import { Dialog } from "../ui/parts";
import {
  changedWorkoutLink,
  exerciseIdsIn,
  startedReply,
  withoutStartedReply,
  type ChatLink,
  type LinkKind,
} from "./chatLink";
import { composerNotice, firstName, type ChatMessage } from "./chatModel";
import {
  composerResolver,
  EMPTY_COMPOSER,
  type ComposerValues,
} from "./chatForm";
import { useChat } from "./ChatProvider";
import { ThreadView, type WorkoutGoTo } from "./ThreadView";
import { useTranslationLines } from "./useTranslationLines";

const NO_MESSAGES: ChatMessage[] = [];
/** In the address the editor goes back to: the workout the coach opened. */
const OPENED = "opened";

const SEND_TITLE = {
  meal_plan: "webCoachTools:chat.send.meal_plan",
  workout: "webCoachTools:chat.send.workout",
  form: "webCoachTools:chat.send.form",
} as const satisfies Record<LinkKind, string>;
const NONE_YET = {
  meal_plan: "webCoachTools:chat.noneYet.meal_plan",
  workout: "webCoachTools:chat.noneYet.workout",
  form: "webCoachTools:chat.noneYet.form",
} as const satisfies Record<LinkKind, string>;

/**
 * Pick a workout, meal plan or form to link (the coach's own). `only`
 * limits it to one kind (the C6a "Send a workout" quick reply).
 */
function LinkPicker({
  only,
  onPick,
  onClose,
}: {
  only: LinkKind | null;
  onPick(link: ChatLink): void;
  onClose(): void;
}) {
  const t = useT();
  const api = useCoachApi();
  const opts = { networkMode: COACH_NETWORK_MODE, staleTime: 60_000 } as const;
  const workouts = useQuery({
    queryKey: coachKeys.workouts,
    queryFn: () => api.workouts(),
    ...opts,
  });
  const plans = useQuery({
    queryKey: coachKeys.mealPlans,
    queryFn: () => api.mealPlans(),
    ...opts,
  });
  const forms = useQuery({
    queryKey: coachKeys.forms,
    queryFn: () => api.forms(),
    ...opts,
  });
  const sections: {
    kind: LinkKind;
    title: string;
    items?: { id: string; title: string }[];
  }[] = [
    {
      kind: "workout",
      title: t("webCoachTools:say.workouts"),
      items: workouts.data?.map((w) => ({ id: w.id, title: w.name })),
    },
    {
      kind: "meal_plan",
      title: t("webCoachTools:say.mealPlans"),
      items: plans.data?.map((m) => ({ id: m.id, title: m.name })),
    },
    {
      kind: "form",
      title: t("webCoachTools:chat.forms"),
      items: forms.data
        ?.filter((f) => !f.archivedAt)
        .map((f) => ({ id: f.id, title: f.title })),
    },
  ];
  const shown = only ? sections.filter((s) => s.kind === only) : sections;
  return (
    <Dialog
      title={only ? t(SEND_TITLE[only]) : t("webCoachTools:chat.sendAny")}
      onClose={onClose}
    >
      {shown.map((s) => (
        <div key={s.kind} style={{ marginTop: 12 }}>
          <p className="eb">{s.title}</p>
          {!s.items ? (
            <p className="hint">{t("common:loadingEllipsis")}</p>
          ) : s.items.length === 0 ? (
            <p className="hint">{t(NONE_YET[s.kind])}</p>
          ) : (
            <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {s.items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="lk"
                    onClick={() =>
                      onPick({ kind: s.kind, id: item.id, title: item.title })
                    }
                  >
                    {item.title}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
      <div
        style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}
      >
        <button type="button" className="btn ghost sm" onClick={onClose}>
          {t("common:cancel")}
        </button>
      </div>
    </Dialog>
  );
}

/**
 * <ThreadPane> — the conversation with one client, used by Messages (C6a)
 * and the client's Messages tab (C3.6a). The composer is a react-hook-form
 * with a TypeBox schema; sending goes through the chat provider.
 */
export function ThreadPane({
  channel,
  quickReplies = false,
}: {
  channel: ChatChannel;
  /** C6a quick replies above the composer (Messages, not the client tab). */
  quickReplies?: boolean;
}) {
  const t = useT();
  const chat = useChat();
  const translations = useTranslationLines(channel);
  const [file, setFile] = useState<File | null>(null);
  // null: closed; "all": every kind; else only that kind.
  const [picking, setPicking] = useState<LinkKind | "all" | null>(null);
  const form = useForm<ComposerValues>({
    resolver: composerResolver,
    defaultValues: EMPTY_COMPOSER,
  });
  const values = form.watch();
  const { openThread } = chat;
  useEffect(
    () => openThread(channel.channelId),
    [openThread, channel.channelId],
  );

  const name =
    channel.otherParty.name?.trim() || t("webCoachTools:chat.yourClient");
  const frozen = channel.state === "frozen";
  const messages = chat.messages[channel.channelId] ?? NO_MESSAGES;
  const clientId = channel.otherParty.id;
  const { pathname, state, search } = useLocation();
  const navigate = useNavigate();

  // C13k: back from the editor with a change saved. It is attached and a
  // reply started; nothing sends until the coach presses send.
  const { setValue } = form;
  useEffect(() => {
    const saved = readSavedChange(state);
    const opened = new URLSearchParams(search).get(OPENED);
    if (!saved && !opened) return;
    if (saved?.clientId === clientId && !frozen) {
      const link = changedWorkoutLink(saved, opened);
      setValue("link", link);
      setValue("text", startedReply(link));
    }
    void navigate(pathname, { replace: true, state: null });
  }, [state, pathname, search, navigate, clientId, frozen, setValue]);

  const exerciseIds = useMemo(
    () => [
      ...new Set(
        messages.flatMap((m) =>
          m.attachments.flatMap((a) =>
            a.type === "link" ? exerciseIdsIn(a.link) : [],
          ),
        ),
      ),
    ],
    [messages],
  );
  const names = useExerciseNames(exerciseIds);

  /** Where a client's workout goes (C13j). Not once coaching has ended. */
  const workoutGoTo = (
    m: ChatMessage,
    link: ChatLink,
    words: string,
  ): WorkoutGoTo | null => {
    if (frozen || m.userId === chat.me) return null;
    const opened = link.finished ? link.finished.workoutId : link.id;
    const context = {
      clientId,
      ask: {
        from: "message" as const,
        text: words,
        at: m.createdAt,
        exercise: link.exercise
          ? {
              id: link.exercise.id,
              name: names.get(link.exercise.id) ?? link.exercise.name,
            }
          : null,
      },
      returnTo: opened
        ? `${pathname}?${OPENED}=${encodeURIComponent(opened)}`
        : pathname,
      workoutName: link.title,
    };
    if (link.kind === "finished_workout")
      return {
        kind: "open",
        ...finishedWorkoutLink({ ...context, sessionId: link.id }),
      };
    return link.kind === "workout"
      ? {
          kind: "change",
          ...clientWorkoutLink({ ...context, workoutId: link.id }),
        }
      : null;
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

  const submit = form.handleSubmit(async (v) => {
    const input = { text: v.text, link: v.link, file };
    form.reset(EMPTY_COMPOSER);
    setFile(null);
    await chat.send(channel.channelId, input);
  });

  return (
    <>
      <ThreadView
        me={chat.me ?? ""}
        messages={messages}
        exerciseNameOf={(id) => names.get(id)}
        workoutGoTo={workoutGoTo}
        pending={chat.pending[channel.channelId] ?? []}
        otherLastReadAt={
          chat.summaries[channel.channelId]?.otherLastReadAt ?? null
        }
        loading={chat.status === "connecting"}
        readOnly={frozen ? t("webCoachTools:chat.readOnly") : null}
        notice={composerNotice(chat.status)}
        composer={{
          text: values.text,
          placeholder: t("webCoachTools:chat.messageTo", {
            name: firstName(name),
          }),
          link: values.link,
          photo: values.photo,
          error: form.formState.errors.text?.message ?? null,
          disabled: chat.status !== "ready",
          onText: (text) => {
            form.setValue("text", text);
            if (form.formState.errors.text) form.clearErrors("text");
          },
          onPhoto: (f) => {
            setFile(f);
            form.setValue("photo", f.name);
          },
          onPickLink: (only) => setPicking(only ?? "all"),
          onRemoveLink: () => setLink(null),
          onRemovePhoto: () => {
            setFile(null);
            form.setValue("photo", null);
          },
          onSend: () => void submit(),
          quickReplies: quickReplies
            ? {
                resourcesHref: `/coach/clients/${encodeURIComponent(channel.otherParty.id)}/resources`,
              }
            : null,
        }}
        translations={translations}
        onRetry={(id) => void chat.retry(channel.channelId, id)}
        onDiscard={(id) => chat.discard(channel.channelId, id)}
      />
      {picking && (
        <LinkPicker
          only={picking === "all" ? null : picking}
          onClose={() => setPicking(null)}
          onPick={(link) => {
            setLink(link);
            setPicking(null);
          }}
        />
      )}
    </>
  );
}
