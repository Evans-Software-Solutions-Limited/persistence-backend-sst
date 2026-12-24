// A page with only the text in it; see ../bundledText.test.ts.
import { t } from "@persistence/i18n";
import { restoreLanguage } from "../../language";

void restoreLanguage().then(() => console.log(t("close")));
void import("@persistence/i18n/web-coach");
