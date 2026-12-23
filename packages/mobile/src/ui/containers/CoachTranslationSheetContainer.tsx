import { Alert } from "react-native";
import * as Clipboard from "expo-clipboard";

import { firstNameOf } from "@/domain/services/chat.service";
import { useCoachTranslations } from "@/state/coach-translations";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useT } from "@/ui/hooks/useT";
import { ChatTranslationSheet } from "@/ui/presenters/chat/ChatTranslationSheet";

/**
 * M3's options for text a coach wrote (PER-246): the same sheet as chat's.
 * Mounted at the root, after the sheets that show coaches' text.
 */
export function CoachTranslationSheetContainer() {
  const t = useT();
  const { api } = useAdapters();
  const { options, open, close, toggleOriginal } = useCoachTranslations();
  const line = options?.line ?? null;

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(options?.shown ?? "");
    } catch {
      Alert.alert(t("somethingWentWrong"));
    }
  };

  /** One line can stand for a question, its help and its choices. */
  const report = async () => {
    const sent = await Promise.all(
      (line?.ids ?? []).map((id) => api.reportTranslation(id)),
    );
    Alert.alert(
      sent.every((r) => r.ok)
        ? t("together:partners.done.reported")
        : t("somethingWentWrong"),
    );
  };

  return (
    <ChatTranslationSheet
      visible={open && line !== null}
      from={line?.from ?? null}
      name={options?.coachName?.trim() ? firstNameOf(options.coachName) : null}
      showsOriginal={line?.showsOriginal ?? false}
      onClose={close}
      onToggleOriginal={() => {
        close();
        if (line) toggleOriginal(line);
      }}
      onCopy={() => {
        close();
        void copy();
      }}
      onReport={() => {
        close();
        void report();
      }}
    />
  );
}
