import type { Language } from "@persistence/i18n";
import { useT } from "@/lib/useT";
import { IconLanguage } from "./icons";

/** What the line under a translated text says. `from` is null for "Translated". */
export type TranslationLineState =
  | { kind: "translated"; from: Language | null; showsOriginal: boolean }
  | { kind: "failed"; asking: boolean };

/**
 * H9 (PER-246): under what a client wrote while they haven't turned
 * translation on. Nothing to press: only the client can.
 */
export function NotTranslatedLine({ className }: { className?: string }) {
  const t = useT();
  return (
    <span className={`chat-translation${className ? ` ${className}` : ""}`}>
      <IconLanguage size={14} />
      <span>{t("webCoachTools:chat.translation.off")}</span>
    </span>
  );
}

/**
 * W1 (PER-246): the quiet line under translated text, "Translated from
 * German · Show original", or "Couldn’t translate yet · Try again" under the
 * original of a chat message.
 */
export function TranslationLine({
  line,
  onToggleOriginal,
  onTryAgain,
  className,
}: {
  line: TranslationLineState;
  onToggleOriginal(): void;
  /** Only chat can ask again; answers and notes are retried by the server. */
  onTryAgain?(): void;
  className?: string;
}) {
  const t = useT();
  const failed = line.kind === "failed";
  return (
    <span className={`chat-translation${className ? ` ${className}` : ""}`}>
      <IconLanguage size={14} />
      <span>
        {failed
          ? t("webCoachTools:chat.translation.failed")
          : line.showsOriginal
            ? t(
                `webCoachTools:chat.translation.original.${line.from ?? "other"}`,
              )
            : t(`webCoachTools:chat.translation.from.${line.from ?? "other"}`)}
      </span>
      <span aria-hidden="true" className="dot">
        ·
      </span>
      <button
        type="button"
        disabled={failed && line.asking}
        onClick={failed ? onTryAgain : onToggleOriginal}
      >
        {failed
          ? t("common:tryAgain")
          : line.showsOriginal
            ? t("webCoachTools:chat.translation.showTranslation")
            : t("webCoachTools:chat.translation.showOriginal")}
      </button>
    </span>
  );
}
