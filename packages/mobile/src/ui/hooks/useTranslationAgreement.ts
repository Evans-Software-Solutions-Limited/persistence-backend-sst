import { t } from "@persistence/i18n";
import { useCallback, useRef, useState } from "react";

import { getApiBaseUrl } from "@/adapters/api";
import { processSyncQueue } from "@/application/commands/sync.command";
import {
  agreeToTranslationCommand,
  declineTranslationCommand,
} from "@/application/commands/translationConsent.command";
import type {
  TranslationConsent,
  TranslationConsentSource,
} from "@/domain/models/translationConsent";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";

export type TranslationAgreement = {
  /** What `<TranslationConsentSheet>` shows. */
  sheet: {
    visible: boolean;
    isSubmitting: boolean;
    error: string | null;
    onConfirm(): void;
    /** "Not now", closing it or swiping it away: all the same answer. */
    onClose(): void;
  };
  /** Opening the sheet isn't agreeing. */
  open(consent: TranslationConsent): void;
  notNow(consent: TranslationConsent): void;
  turnOff(consent: TranslationConsent): void;
};

/** A client answering about translation with a coach (PER-246, H1–H10). */
export function useTranslationAgreement(
  source: TranslationConsentSource,
): TranslationAgreement {
  const { api, auth, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const [asked, setAsked] = useState<TranslationConsent | null>(null);
  const [visible, setVisible] = useState(false);
  const [isSubmitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);

  const decline = useCallback(
    (relationshipId: string, choice: "not_now" | "turn_off") => {
      if (!userId) return;
      declineTranslationCommand(
        { storage, userId },
        relationshipId,
        choice,
        source,
      );
      void processSyncQueue(storage, auth, getApiBaseUrl()).catch(() => {});
    },
    [auth, source, storage, userId],
  );

  const onConfirm = async () => {
    if (!asked || !userId || submitting.current) return;
    submitting.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const saved = await agreeToTranslationCommand(
        { api, auth, storage, userId },
        asked.relationshipId,
        source,
      );
      if (saved.ok) setVisible(false);
      else {
        setError(
          saved.error.status === 409
            ? t("errors:consent_wording_changed")
            : t("account:translationConsent.sheet.failed"),
        );
      }
    } catch {
      setError(t("account:translationConsent.sheet.failed"));
    } finally {
      submitting.current = false;
      setSubmitting(false);
    }
  };

  const onClose = () => {
    setVisible(false);
    // Their yes is on its way; and someone who already said no isn't asked.
    if (submitting.current || !visible || asked?.state !== "ask") return;
    decline(asked.relationshipId, "not_now");
  };

  return {
    sheet: {
      visible,
      isSubmitting,
      error,
      onConfirm: () => void onConfirm(),
      onClose,
    },
    open: (consent) => {
      setAsked(consent);
      setError(null);
      setVisible(true);
    },
    notNow: (consent) => decline(consent.relationshipId, "not_now"),
    turnOff: (consent) => decline(consent.relationshipId, "turn_off"),
  };
}
