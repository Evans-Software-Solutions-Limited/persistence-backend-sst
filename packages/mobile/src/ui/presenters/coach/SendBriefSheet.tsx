import { useCallback, useEffect, useState } from "react";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Text, View } from "@tamagui/core";
import { BottomSheet } from "@/ui/components/foundation/BottomSheet";
import { Btn } from "@/ui/components/foundation/Btn";
import { useSendBriefSheet } from "@/state/send-brief-sheet";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useCloseAfterSave } from "@/ui/hooks/useCloseAfterSave";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <SendBriefSheet> — coach sends a client a short free-text brief (M17).
 * Root-mounted; opened from Client Detail's Quick Actions. The client gets a
 * `coach_brief` notification (+ best-effort push) deep-linking their Training
 * page, so the composer frames the message as "what to look at".
 *
 * ONLINE-ONLY (direct adapter call, never the sync queue — mirrors the other
 * coach writes). Mirrors <CoachNoteSheet>'s structure.
 */

/** Keep in sync with the backend `CLIENT_BRIEF_MAX_LENGTH`. */
export const BRIEF_MAX_LENGTH = 500;

export function SendBriefSheet() {
  const { color } = usePalette();
  const t = useT();
  const open = useSendBriefSheet((s) => s.open);
  const clientId = useSendBriefSheet((s) => s.clientId);
  const clientName = useSendBriefSheet((s) => s.clientName);
  const closeSheet = useSendBriefSheet((s) => s.closeSheet);
  const startSave = useCloseAfterSave(open, closeSheet);
  const onSent = useSendBriefSheet((s) => s.onSent);

  const { api } = useAdapters();

  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMessage("");
    setFailed(false);
    setSubmitting(false);
  }, [open]);

  const trimmed = message.trim();
  const canSend = clientId !== null && trimmed !== "" && !submitting;

  const handleSend = useCallback(async () => {
    if (!canSend || clientId === null) return;
    setFailed(false);
    setSubmitting(true);
    const save = startSave();
    const result = await api.sendClientBrief(clientId, { message: trimmed });
    setSubmitting(false);
    if (result.ok) {
      save.close();
      onSent?.();
      return;
    }
    setFailed(true);
  }, [api, canSend, clientId, trimmed, startSave, onSent]);

  return (
    <BottomSheet
      visible={open}
      onClose={closeSheet}
      title={t("coachTools:brief.title")}
      accent="trainer"
      height="default"
    >
      <View gap={16} testID="send-brief-sheet">
        <View gap={8}>
          <Text
            fontFamily="$display"
            fontSize={10.5}
            fontWeight="600"
            letterSpacing={1.7}
            textTransform="uppercase"
            color="$text3"
          >
            {clientName
              ? t("coachTools:brief.for", { name: clientName })
              : t("coachTools:brief.brief")}
          </Text>
          <TextInput
            value={message}
            onChangeText={setMessage}
            placeholder={t("coachTools:brief.placeholder")}
            placeholderTextColor={color.$text3}
            multiline
            autoCorrect
            maxLength={BRIEF_MAX_LENGTH}
            testID="send-brief-message"
            style={{
              minHeight: 120,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: color.$surface3,
              backgroundColor: color.$surface2,
              paddingHorizontal: 14,
              paddingTop: 12,
              paddingBottom: 12,
              color: color.$text,
              fontSize: 14,
              textAlignVertical: "top",
            }}
          />
          <Text
            fontFamily="$body"
            fontSize={11}
            color="$text3"
            textAlign="right"
            testID="send-brief-count"
          >
            {`${message.length}/${BRIEF_MAX_LENGTH}`}
          </Text>
        </View>

        <Text fontFamily="$body" fontSize={12.5} color="$text3">
          {t("coachTools:brief.note")}
        </Text>

        {failed ? (
          <Text
            fontFamily="$body"
            fontSize={13}
            color="$errorText"
            testID="send-brief-error"
          >
            {t("coachTools:brief.failed")}
          </Text>
        ) : null}

        <Btn
          variant="filled"
          tone="trainer"
          disabled={!canSend}
          onPress={handleSend}
          testID="send-brief-submit"
        >
          {submitting
            ? t("coachTools:brief.sending")
            : t("coachTools:brief.title")}
        </Btn>
      </View>
    </BottomSheet>
  );
}
