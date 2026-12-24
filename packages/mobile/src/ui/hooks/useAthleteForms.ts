import type { Language } from "@persistence/i18n";
import type { UploadFile } from "@/domain/models/uploadFile";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { randomUUID } from "expo-crypto";
import { compressImageForUpload } from "@/shared/utils/uploadImage";
import { getApiBaseUrl } from "@/adapters/api";
import {
  FORM_LOCAL_TABLES,
  FORM_REQUESTS_TABLES,
  SYNC_QUEUE_TABLES,
} from "@/adapters/storage/tables";
import {
  notDismissed,
  withLiveQueue,
} from "@/domain/services/athleteForms.service";
import {
  dismissFormCommand,
  liveFormDismissalIds,
  liveFormResponseIds,
  markJoinIntroSeenCommand,
  pruneFormLocals,
  queueFormResponseCommand,
  saveFormDraftCommand,
  sendFormNowCommand,
  type SendNowOutcome,
} from "@/application/commands/athleteForms.command";
import { processSyncQueue } from "@/application/commands/sync.command";
import { savePendingProgressPhotosCommand } from "@/application/commands/progressPhotos.command";
import type { PendingProgressPhoto } from "@/domain/models/progressPhotos";
import { localDayISO } from "@/shared/utils";
import type {
  AnswerValue,
  AthleteFormRequest,
  AthleteFormRequests,
  DismissibleForm,
  LocalFormState,
} from "@/domain/models/athleteForms";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";
import {
  useCachedResource,
  type CachedResourceState,
} from "./useCachedResource";

/**
 * PER-130 (APP-C2): the athlete's due forms, cache-first from
 * `cached_form_requests` so they show (and can be filled in) offline, plus
 * each one's draft and send state from `form_request_local`.
 */

const NO_REQUESTS: AthleteFormRequest[] = [];

/** Every mounted `useAthleteForms` re-reads the local states through this. */
const reloaders = new Set<() => void>();

/** Re-read `form_request_local` in every mounted `useAthleteForms`, now. */
export function notifyFormLocalsChanged(): void {
  for (const reload of [...reloaders]) reload();
}

export type AthleteFormsState = CachedResourceState<AthleteFormRequests> & {
  /** Due forms in Coach-tab order, without dismissed ones; [] until read. */
  requests: AthleteFormRequest[];
  locals: LocalFormState[];
};

export function useAthleteForms(opts?: {
  enabled?: boolean;
}): AthleteFormsState {
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;

  const res = useCachedResource<AthleteFormRequests>({
    read: (s, uid) => ({ value: s.getCachedFormRequests(uid), isStale: true }),
    fetcher: (api) => api.getMyFormRequests(),
    write: (s, uid, value) => {
      s.cacheFormRequests(uid, value);
      pruneFormLocals(s, uid, value.requests);
      notifyFormLocalsChanged();
    },
    tables: FORM_REQUESTS_TABLES,
    enabled: opts?.enabled,
  });

  // A send whose queue row has died counts as a draft again (#571).
  const read = useCallback(
    () =>
      userId
        ? withLiveQueue(
            storage.getLocalFormStates(userId),
            liveFormResponseIds(storage, userId),
            liveFormDismissalIds(storage, userId),
          )
        : [],
    [storage, userId],
  );
  const [locals, setLocals] = useState<LocalFormState[]>(read);
  useEffect(() => {
    const reload = () => setLocals(read());
    reload();
    reloaders.add(reload);
    // The queue too: a send that dies (or is discarded) makes the form
    // fillable again.
    const unsubscribe = storage.subscribe(
      [...FORM_LOCAL_TABLES, ...SYNC_QUEUE_TABLES],
      reload,
    );
    return () => {
      reloaders.delete(reload);
      unsubscribe();
    };
  }, [storage, read]);

  const all = res.data?.requests ?? NO_REQUESTS;
  const requests = useMemo(() => notDismissed(all, locals), [all, locals]);

  return { ...res, requests, locals };
}

const FORM_PHOTO_MAX_EDGE = 1600;
const FORM_PHOTO_JPEG_QUALITY = 0.8;

/**
 * The photo as a JPEG for upload: the API takes JPEG only, up to 10 MB; the
 * shared upload compression (PER-163) keeps it at most 800 KB.
 */
export async function readFormPhoto(uri: string): Promise<UploadFile> {
  const jpeg = await compressImageForUpload(
    { uri },
    { maxEdge: FORM_PHOTO_MAX_EDGE, quality: FORM_PHOTO_JPEG_QUALITY },
  );
  return jpeg.blob;
}

export type AthleteFormActions = {
  saveDraft: (
    request: AthleteFormRequest,
    answers: Record<string, AnswerValue>,
    step: number,
    prefilled?: Record<string, string>,
  ) => void;
  markIntroSeen: (requests: readonly AthleteFormRequest[]) => void;
  /** PER-247: take an overdue or missed form off the athlete's lists. */
  dismiss: (form: DismissibleForm) => void;
  /** No photos: wait on the phone and send through the queue. */
  queueSend: (
    request: AthleteFormRequest,
    draft: Record<string, AnswerValue>,
    answers: Record<string, unknown>,
    /** What "Filled for you" put in (PER-154, `filledInValues`). */
    filled?: Record<string, string>,
  ) => void;
  /** Photos: upload, then send straight away (needs a connection). */
  sendNow: (
    request: AthleteFormRequest,
    draft: Record<string, AnswerValue>,
    photos: readonly { field: string; uri: string }[],
    toApiAnswers: (
      values: Record<string, AnswerValue>,
      language: Language,
    ) => Record<string, unknown>,
    filled?: Record<string, string>,
  ) => Promise<{ outcome: SendNowOutcome; draft: Record<string, AnswerValue> }>;
  /**
   * PER-154 (C4f): save a sent form's progress photos (front, side, back) to
   * Photos, through the progress-photos upload worker (PER-137).
   */
  saveProgressPhotos: (sets: readonly PendingProgressPhoto[][]) => void;
};

export function useAthleteFormActions(): AthleteFormActions {
  const { api, auth, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const userRef = useRef(userId);
  userRef.current = userId;

  const drain = useCallback(async () => {
    try {
      await processSyncQueue(storage, auth, getApiBaseUrl());
    } catch (err) {
      console.error("[useAthleteFormActions] queue flush failed:", err);
    }
    notifyFormLocalsChanged();
  }, [auth, storage]);

  return useMemo<AthleteFormActions>(
    () => ({
      saveDraft: (request, answers, step, prefilled) => {
        const uid = userRef.current;
        if (!uid) return;
        saveFormDraftCommand(
          { storage, userId: uid },
          request,
          answers,
          step,
          prefilled,
        );
      },
      markIntroSeen: (requests) => {
        const uid = userRef.current;
        if (!uid) return;
        markJoinIntroSeenCommand({ storage, userId: uid }, requests);
        notifyFormLocalsChanged();
      },
      dismiss: (form) => {
        const uid = userRef.current;
        if (!uid) return;
        if (!dismissFormCommand({ storage, userId: uid }, form)) return;
        notifyFormLocalsChanged();
        void drain();
      },
      queueSend: (request, draft, answers, filled) => {
        const uid = userRef.current;
        if (!uid) return;
        queueFormResponseCommand(
          { storage, userId: uid },
          request,
          draft,
          answers,
          filled,
        );
        notifyFormLocalsChanged();
        void drain();
      },
      sendNow: async (request, draft, photos, toApiAnswers, filled) => {
        const uid = userRef.current;
        if (!uid) {
          return { outcome: { kind: "failed", reason: "network" }, draft };
        }
        const result = await sendFormNowCommand(
          {
            storage,
            userId: uid,
            api,
            readPhoto: readFormPhoto,
            newKey: randomUUID,
          },
          request,
          draft,
          photos,
          toApiAnswers,
          filled,
        );
        notifyFormLocalsChanged();
        return result;
      },
      saveProgressPhotos: (sets) => {
        const uid = userRef.current;
        if (!uid) return;
        for (const photos of sets) {
          try {
            savePendingProgressPhotosCommand(storage, uid, {
              takenOn: localDayISO(),
              photos,
            });
          } catch (err) {
            // The form has sent; a set that can't be kept doesn't undo that.
            console.warn("[useAthleteFormActions] photos not saved:", err);
          }
        }
      },
    }),
    [api, storage, drain],
  );
}
