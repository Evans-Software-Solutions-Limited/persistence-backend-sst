import * as Clipboard from "expo-clipboard";

import { firstNameOf } from "@/domain/services/chat.service";
import {
  type CoachTranslationOptions,
  useCoachTranslations,
} from "@/state/coach-translations";
import { showPopUp } from "@/ui/components/foundation";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useT } from "@/ui/hooks/useT";
import { ChatTranslationSheet } from "@/ui/presenters/chat/ChatTranslationSheet";

/**
 * M3's options for text a coach or client wrote (PER-246): the same sheet as
 * chat's.
 * Mounted at the root, after the sheets that show such text.
 */
export function CoachTranslationSheetContainer() {
  const options = useCoachTranslations((s) => s.options);
  return options && <Sheet options={options} />;
}

function Sheet({ options }: { options: CoachTranslationOptions }) {
  const t = useT();
  const { api } = useAdapters();
  const { open, close, toggleOriginal } = useCoachTranslations();
  const { line, shown, authorName } = options;

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(shown);
    } catch {
      showPopUp(t("somethingWentWrong"));
    }
  };

  const report = async () => {
    const sent = await api.reportTranslation(line.ids);
    showPopUp(
      sent.ok ? t("together:partners.done.reported") : t("somethingWentWrong"),
    );
  };

  return (
    <ChatTranslationSheet
      visible={open}
      from={line.from}
      name={authorName?.trim() ? firstNameOf(authorName) : null}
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
