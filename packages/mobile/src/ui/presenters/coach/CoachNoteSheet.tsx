import { useCallback, useEffect, useState } from "react";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Text, View } from "@tamagui/core";
import { BottomSheet } from "@/ui/components/foundation/BottomSheet";
import { Btn } from "@/ui/components/foundation/Btn";
import { useCoachNoteSheet } from "@/state/coach-note-sheet";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useCloseAfterSave } from "@/ui/hooks/useCloseAfterSave";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <CoachNoteSheet> — add / edit / delete a private coach note for a client
 * (M8 Coach Phase 12). Root-mounted; opened from Client Detail's Notes card.
 *
 *  - create mode (`editNote === null`): `POST /trainers/me/clients/:id/notes`.
 *  - edit mode (`editNote` set): `PUT …/:noteId` (Save) or `DELETE …/:noteId`.
 *
 * Content-only composer — the prototype's note rows are date + body, no title,
 * so `title` is sent empty and `noteType` defaults server-side. ONLINE-ONLY
 * (direct adapter call, never the sync queue — mirrors the other coach writes);
 * the container refreshes the aggregate on `onSaved` so the card re-reads.
 */
export function CoachNoteSheet() {
  const { color } = usePalette();
  const t = useT();
  const open = useCoachNoteSheet((s) => s.open);
  const clientId = useCoachNoteSheet((s) => s.clientId);
  const editNote = useCoachNoteSheet((s) => s.editNote);
  const onSaved = useCoachNoteSheet((s) => s.onSaved);
  const closeSheet = useCoachNoteSheet((s) => s.closeSheet);
  const startSave = useCloseAfterSave(open, closeSheet);

  const { api } = useAdapters();

  const isEdit = editNote !== null;

  const [content, setContent] = useState("");
  const [error, setError] = useState<"save" | "delete" | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!open) {
      setContent("");
      setError(null);
      setSubmitting(false);
      setDeleting(false);
      return;
    }
    setContent(editNote?.content ?? "");
    setError(null);
    setSubmitting(false);
    setDeleting(false);
  }, [open, editNote]);

  const trimmed = content.trim();
  const busy = submitting || deleting;
  const canSave = clientId !== null && trimmed !== "" && !busy;

  const handleSave = useCallback(async () => {
    if (!canSave || clientId === null) return;
    setError(null);
    setSubmitting(true);
    const save = startSave();
    const result =
      isEdit && editNote
        ? await api.updateClientNote(clientId, editNote.noteId, {
            content: trimmed,
          })
        : await api.createClientNote(clientId, { content: trimmed });
    setSubmitting(false);
    if (result.ok) {
      onSaved?.();
      save.close();
      return;
    }
    setError("save");
  }, [api, canSave, clientId, isEdit, editNote, trimmed, onSaved, startSave]);

  const handleDelete = useCallback(async () => {
    if (clientId === null || !editNote || busy) return;
    setError(null);
    setDeleting(true);
    const save = startSave();
    const result = await api.deleteClientNote(clientId, editNote.noteId);
    setDeleting(false);
    if (result.ok) {
      onSaved?.();
      save.close();
      return;
    }
    setError("delete");
  }, [api, clientId, editNote, busy, onSaved, startSave]);

  return (
    <BottomSheet
      visible={open}
      onClose={closeSheet}
      title={isEdit ? t("coach:noteSheet.edit") : t("coach:noteSheet.add")}
      accent="trainer"
      height="default"
    >
      <View gap={16} testID="coach-note-sheet">
        <View gap={8}>
          <Text
            fontFamily="$display"
            fontSize={10.5}
            fontWeight="600"
            letterSpacing={1.7}
            textTransform="uppercase"
            color="$text3"
          >
            {t("coach:plans.note")}
          </Text>
          <TextInput
            value={content}
            onChangeText={setContent}
            placeholder={t("coach:noteSheet.placeholder")}
            placeholderTextColor={color.$text3}
            multiline
            autoCorrect
            testID="coach-note-content"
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
        </View>

        {error ? (
          <Text
            fontFamily="$body"
            fontSize={13}
            color="$errorText"
            testID="coach-note-error"
          >
            {error === "save"
              ? t("coach:noteSheet.saveFailed")
              : t("coach:noteSheet.deleteFailed")}
          </Text>
        ) : null}

        <Btn
          variant="filled"
          tone="trainer"
          disabled={!canSave}
          onPress={handleSave}
          testID="coach-note-submit"
        >
          {submitting
            ? t("coach:quickEdit.saving")
            : isEdit
              ? t("coach:plans.saveNote")
              : t("coach:noteSheet.addButton")}
        </Btn>

        {isEdit ? (
          <Btn
            variant="soft"
            tone="ember"
            disabled={busy}
            onPress={handleDelete}
            testID="coach-note-delete"
          >
            {deleting
              ? t("coach:noteSheet.deleting")
              : t("coach:noteSheet.delete")}
          </Btn>
        ) : null}
      </View>
    </BottomSheet>
  );
}
