// The one place that loads the server's text, in every language (PER-246).
import "@persistence/i18n/server";

export { type Language, type Translate, translator } from "@persistence/i18n";
