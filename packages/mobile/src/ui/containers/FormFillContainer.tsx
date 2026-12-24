import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard } from "react-native";
import { useForm } from "react-hook-form";
import { useLocalSearchParams, useRouter } from "expo-router";
import { DEFAULT_LANGUAGE, translator } from "@persistence/i18n";
import { useRewriteNumbers } from "@/ui/hooks/useRewriteNumbers";
import { useT } from "@/ui/hooks/useT";

import type {
  AnswerValue,
  AthleteFormRequest,
  LocalFormState,
  PhotoAnswer,
} from "@/domain/models/athleteForms";
import type { ProgressPhotoPose } from "@/domain/models/progressPhotos";
import {
  applyPrefill,
  filledRows,
  filledInValues,
  prefillNote,
} from "@/domain/services/formPrefill.service";
import {
  isWaiting,
  nextJoiningForm,
} from "@/domain/services/athleteForms.service";
import { trainPlanRoute } from "@/ui/navigation/trainPlan";
import { applyServerErrors, messageAt } from "@/shared/form";
import {
  answerDefaults,
  answerForm,
  answeredCount,
  emptyPoses,
  fieldOf,
  firstErrorIndex,
  hasPhotoAnswer,
  numbersInCurrentLanguage,
  photosToUpload,
  progressPhotoSets,
  type AnswerValues,
} from "@/ui/forms/formAnswerForms";
import { pickFormPhoto } from "@/ui/hooks/formPhotoPicker";
import { useFormPrefill } from "@/ui/hooks/useFormPrefill";
import { useProgressPhotoCapture } from "@/ui/hooks/useProgressPhotoCapture";
import {
  useAthleteFormActions,
  useAthleteForms,
} from "@/ui/hooks/useAthleteForms";
import { useAuth } from "@/ui/hooks/useAuth";
import { useTranslationAgreement } from "@/ui/hooks/useTranslationAgreement";
import { useTranslationConsents } from "@/ui/hooks/useTranslationConsents";
import {
  calledBy,
  consentWith,
  hasTypedAnswer,
  shouldAsk,
  takesTyping,
} from "@/domain/services/translationConsent.service";
import { TranslationConsentSheet } from "@/ui/presenters/translation/TranslationConsentSheet";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { FormFillPresenter } from "@/ui/presenters/athleteForms/FormFillPresenter";

const BANNERS = {
  photosNeedConnection: "train:forms.fill.photosNeedConnection",
  sendFailed: "train:forms.fill.sendFailed",
  photoUnreadable: "train:forms.fill.photoUnreadable",
  checkAnswers: "train:forms.fill.checkAnswers",
} as const;

const english = translator("en");

/**
 * The banners' English; the screen gets its own language. Copy for a form
 * with photos that can't send right now is new (PER-130).
 */
export const PHOTOS_NEED_CONNECTION = english(BANNERS.photosNeedConnection);
export const SEND_FAILED = english(BANNERS.sendFailed);
export const PHOTO_UNREADABLE = english(BANNERS.photoUnreadable);
export const CHECK_ANSWERS = english(BANNERS.checkAnswers);

const SAVE_DELAY_MS = 400;

/**
 * `/forms/[id]` — PER-130, canvas C4f: fill in one due form, every question
 * on one scrolling page, answered in any order (Brad, Dec 2026; was one
 * question per screen). Works offline: the request and its questions come from the cache,
 * the draft is saved as you go, and Send queues the response. A form with a
 * photo needs a connection to send (upload first, then the response).
 * `?then=joining` carries on to the coach's next joining form (C10q).
 */
export function FormFillContainer() {
  // Re-renders the form's text when the language changes.
  useT();
  const router = useRouter();
  const { id, then } = useLocalSearchParams<{ id: string; then?: string }>();
  const forms = useAthleteForms();
  // PER-154: the prefill read needs the user before the form mounts.
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const live = forms.requests.find((r) => r.id === id) ?? null;
  // Keep the request once seen: sending drops it from the cached list
  // before this screen has gone.
  const [request, setRequest] = useState<AthleteFormRequest | null>(live);
  useEffect(() => {
    if (live && live !== request) setRequest(live);
  }, [live, request]);
  const local = forms.locals.find((l) => l.requestId === id);

  const close = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace(trainPlanRoute() as never);
  }, [router]);

  // Sent from this phone and still able to send: read-only, so it can't be
  // sent a second time (Inspector Brad, #571). Once its queue row dies the
  // hook shows it as a draft again and it's fillable.
  const waiting = isWaiting(local);
  if (!request || !userId || local?.closed || waiting) {
    return (
      <FormFillPresenter
        state={
          local?.closed
            ? "closed"
            : waiting
              ? "waiting"
              : request || (forms.data === null && forms.error === null)
                ? "loading"
                : "missing"
        }
        formTitle={local?.title ?? ""}
        questions={[]}
        answered={0}
        saved={false}
        busy={false}
        banner={null}
        filled={[]}
        scrollTo={null}
        onChange={() => {}}
        onAddPhoto={() => {}}
        onSend={() => {}}
        onClose={close}
      />
    );
  }
  return (
    <FormFill
      key={request.id}
      request={request}
      userId={userId}
      local={local}
      joining={then === "joining"}
      onClose={close}
      openNext={(next) =>
        router.replace({
          pathname: "/(app)/forms/[id]",
          params: { id: next.id, then: "joining" },
        } as never)
      }
      nextJoining={(after) =>
        nextJoiningForm(forms.requests, forms.locals, request.coach.id, after)
      }
    />
  );
}

function FormFill(p: {
  request: AthleteFormRequest;
  userId: string;
  local: LocalFormState | undefined;
  joining: boolean;
  onClose(): void;
  openNext(next: AthleteFormRequest): void;
  nextJoining(afterId: string): AthleteFormRequest | null;
}) {
  const t = useT();
  const { request } = p;
  const questions = request.version.questions;
  const actions = useAthleteFormActions();
  const online = useOnlineStatus();
  const form = useMemo(() => answerForm(questions), [questions]);
  // PER-154 (C4f "Filled for you"): Train and Body answers, under any
  // answer the athlete already saved.
  const prefill = useFormPrefill(request, p.userId);
  // Every answer filled in for this form, this open or an earlier one: kept
  // with the draft, so a kept weight is still sent as filled in.
  const [filled] = useState(() =>
    filledInValues(p.local?.answers, p.local?.prefilled, prefill),
  );
  const capture = useProgressPhotoCapture();
  const rhf = useForm<AnswerValues>({
    resolver: form.resolver,
    defaultValues: applyPrefill(
      numbersInCurrentLanguage(
        questions,
        answerDefaults(questions, p.local?.answers),
        p.local?.language ?? DEFAULT_LANGUAGE,
      ),
      p.local?.answers,
      prefill,
    ),
    mode: "onChange",
  });
  const [saved, setSaved] = useState(
    !!p.local && Object.keys(p.local.answers).length > 0,
  );
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<keyof typeof BANNERS | null>(null);
  const [closed, setClosed] = useState(false);
  // The question to scroll to (the first with an error). A new object each
  // time, so the same question can be scrolled to again.
  const [scrollTo, setScrollTo] = useState<{ index: number } | null>(null);
  const values = rhf.watch();
  const sendingRef = useRef(false);

  const scrollToFirst = useCallback(
    (errors: Record<string, unknown>) => {
      const first = firstErrorIndex(questions, errors);
      if (first !== null) setScrollTo({ index: first });
    },
    [questions],
  );

  /** Every question showing an error, read straight from the form. */
  const currentErrors = useCallback(() => {
    const errors: Record<string, unknown> = {};
    questions.forEach((_q, i) => {
      const e = rhf.getFieldState(fieldOf(i)).error;
      if (e) errors[fieldOf(i)] = e;
    });
    return errors;
  }, [questions, rhf]);

  const showErrors = useCallback(
    (error: unknown) => {
      if (applyServerErrors(error, rhf.setError, form.serverMap)) {
        scrollToFirst(currentErrors());
      }
      setBanner("checkAnswers");
    },
    [rhf, form, scrollToFirst, currentErrors],
  );

  // A queued send the server refused (422) comes back with its errors,
  // shown once when the screen opens.
  const rejected = p.local?.rejected;
  const shownRejection = useRef(false);
  useEffect(() => {
    if (!rejected || shownRejection.current) return;
    shownRejection.current = true;
    showErrors(rejected);
  }, [rejected, showErrors]);

  // "Saved as you go": once an answer changes, the draft follows the
  // answers. The form is one page now, so the draft's `step` is always 0
  // (still written, for the stored shape; a draft's old step is ignored).
  const saveDraft = actions.saveDraft;
  const snapshot = JSON.stringify(values);
  const initial = useRef(snapshot);
  const savedOnce = useRef(false);
  // The language changed with the form open: the numbers in it are rewritten,
  // before anything can read them in the new one. That alone isn't an edit,
  // so an untouched form still has no draft.
  useRewriteNumbers((again) => {
    const untouched = JSON.stringify(rhf.getValues()) === initial.current;
    questions.forEach((q, i) => {
      const text = rhf.getValues(fieldOf(i));
      if (q.type !== "number" || typeof text !== "string") return;
      if (again(text) !== text) rhf.setValue(fieldOf(i), again(text));
    });
    if (untouched) initial.current = JSON.stringify(rhf.getValues());
  });
  useEffect(() => {
    if (sendingRef.current) return;
    if (snapshot === initial.current) return;
    // The first change saves at once: on a send whose queue row died, that
    // save is what retires the row before a reconnect could revive it
    // with the old answers (Inspector Brad, #571).
    const timer = setTimeout(
      () => {
        savedOnce.current = true;
        saveDraft(request, rhf.getValues(), 0, filled);
        setSaved(true);
      },
      savedOnce.current ? SAVE_DELAY_MS : 0,
    );
    return () => clearTimeout(timer);
  }, [snapshot, request, rhf, saveDraft, filled]);

  const done = () => {
    if (p.joining) {
      const next = p.nextJoining(request.id);
      if (next) return p.openNext(next);
    }
    p.onClose();
  };

  const send = async (answers: AnswerValues) => {
    if (sendingRef.current) return;
    setBanner(null);
    if (!hasPhotoAnswer(questions, answers)) {
      sendingRef.current = true;
      actions.queueSend(request, answers, form.toApiAnswers(answers), filled);
      done();
      return;
    }
    if (!online) {
      setBanner("photosNeedConnection");
      return;
    }
    sendingRef.current = true;
    setBusy(true);
    const photos = photosToUpload(questions, answers).map((x) => ({
      field: fieldOf(x.index),
      uri: x.uri,
    }));
    const { outcome, draft } = await actions.sendNow(
      request,
      answers,
      photos,
      form.toApiAnswers,
      filled,
    );
    setBusy(false);
    // Uploaded photos keep their media ids, so a retry doesn't redo them.
    for (const [key, value] of Object.entries(draft)) {
      if (value !== answers[key]) rhf.setValue(key, value);
    }
    if (outcome.kind === "sent") {
      // PER-154 (C4f): progress photos answered here also go to Photos.
      actions.saveProgressPhotos(progressPhotoSets(questions, draft));
      return done();
    }
    sendingRef.current = false;
    if (outcome.kind === "closed") return setClosed(true);
    if (outcome.kind === "invalid") return showErrors(outcome.error);
    setBanner(outcome.reason === "photo" ? "photoUnreadable" : "sendFailed");
  };

  // Send checks every question: each one that needs changing shows its
  // error, and the page scrolls to the first.
  const onSend = async () => {
    await rhf.handleSubmit(send, (errors) => {
      setBanner("checkAnswers");
      scrollToFirst(errors);
    })();
  };

  const onChange = (index: number, value: AnswerValue) => {
    rhf.setValue(fieldOf(index), value, {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  const onAddPhoto = async (index: number, pose?: ProgressPhotoPose) => {
    const field = fieldOf(index);
    if (pose) {
      // PER-154: one pose of a progress-photos answer, as a progress photo
      // (JPEG, long edge ≤ 2048 px). The front is the photo the coach sees,
      // so retaking it drops its upload.
      const photo = await capture.capture(pose);
      if (!photo) return;
      const current = rhf.getValues(field) as PhotoAnswer | undefined;
      const poses = { ...(current?.poses ?? emptyPoses()), [pose]: photo };
      onChange(index, {
        uri: poses.front?.uri ?? null,
        mediaId: pose === "front" ? null : (current?.mediaId ?? null),
        poses,
      });
      return;
    }
    const uri = await pickFormPhoto();
    if (uri) onChange(index, { uri, mediaId: null });
  };

  // PER-246 (H6): only once they have typed something, and only if they
  // haven't been asked. Sending never waits for the answer.
  const canType = questions.some(takesTyping);
  const consents = useTranslationConsents({ enabled: canType });
  const consent = consentWith(consents.data, "client", request.coach.id);
  const agreement = useTranslationAgreement("form");
  const translationOffer =
    shouldAsk(consent) && hasTypedAnswer(questions, (i) => values[fieldOf(i)])
      ? {
          title: t(
            `account:translationConsent.form.reads.${consent.other.language}`,
            { name: calledBy(consent, t("together:chat.yourCoach")) },
          ),
          body: t("account:translationConsent.form.body", {
            name: calledBy(consent, t("train:trainHub.yourCoachMid")),
          }),
          onTurnOn: () => {
            Keyboard.dismiss();
            agreement.open(consent);
          },
        }
      : null;

  return (
    <>
      <FormFillPresenter
        translationOffer={translationOffer}
        state={closed ? "closed" : "form"}
        formTitle={request.title}
        coachName={request.coach.name}
        questions={questions.map((question, i) => ({
          question,
          value: values[fieldOf(i)] ?? null,
          error: messageAt(rhf.formState.errors, fieldOf(i)) ?? null,
          prefillNote: prefillNote(prefill, values, i),
        }))}
        answered={answeredCount(questions, values)}
        saved={saved}
        busy={busy}
        banner={banner ? t(BANNERS[banner]) : null}
        filled={filledRows(questions, prefill, values)}
        scrollTo={scrollTo}
        onChange={onChange}
        onAddPhoto={(index, pose) => void onAddPhoto(index, pose)}
        onSend={() => void onSend()}
        onClose={p.onClose}
      />
      <TranslationConsentSheet {...agreement.sheet} />
    </>
  );
}
