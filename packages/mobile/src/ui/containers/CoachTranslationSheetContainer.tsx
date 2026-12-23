import { Alert } from "react-native";
import * as Clipboard from "expo-clipboard";

import { firstNameOf } from "@/domain/services/chat.service";
import {
  type CoachTranslationOptions,
  useCoachTranslations,
} from "@/state/coach-translations";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useT } from "@/ui/hooks/useT";
import { ChatTranslationSheet } from "@/ui/presenters/chat/ChatTranslationSheet";

/**
 * M3's options for text a coach wrote (PER-246): the same sheet as chat's.
 * Mounted at the root, after the sheets that show coaches' text.
 */
export function CoachTranslationSheetContainer() {
  const options = useCoachTranslations((s) => s.options);
  return options && <Sheet options={options} />;
}

function Sheet({ options }: { options: CoachTranslationOptions }) {
  const t = useT();
  const { api } = useAdapters();
  const { open, close, toggleOriginal } = useCoachTranslations();
  const { line, shown, coachName } = options;

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(shown);
    } catch {
      Alert.alert(t("somethingWentWrong"));
    }
  };

  /** One line can stand for a question, its help and its choices. */
  const report = async () => {
    const sent = await Promise.all(
      line.ids.map((id) => api.reportTranslation(id)),
    );
    Alert.alert(
      sent.every((r) => r.ok)
        ? t("together:partners.done.reported")
        : t("somethingWentWrong"),
    );
  };

  return (
    <ChatTranslationSheet
      visible={open}
      from={line.from}
      name={coachName?.trim() ? firstNameOf(coachName) : null}
      showsOriginal={line.showsOriginal}
      onClose={close}
      onToggleOriginal={() => {
        close();
        toggleOriginal(line);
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
