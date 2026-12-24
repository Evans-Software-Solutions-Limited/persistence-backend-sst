import { t } from "@persistence/i18n";

/**
 * A client's pill in the language on screen (PER-246). The server sends it as
 * finished English: "NEW PR", "2 MISSED" or "4d IDLE". Anything else, such as
 * a pill added on the server later, is shown as it was sent.
 */
export function clientFlagText(label: string): string {
  if (label === "NEW PR") return t("coach:row.newPr");
  const missed = /^(\d+) MISSED$/.exec(label);
  if (missed) return t("coach:row.missedCount", { number: missed[1]! });
  const idle = /^(\d+)d IDLE$/.exec(label);
  if (idle) return t("coach:row.idleDays", { number: idle[1]! });
  return label;
}
