/** Generate standalone Supabase templates; never contacts or changes a project. */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { format } from "prettier";
import {
  EMAIL_SUPPORT,
  emailButton,
  emailFooterText,
  emailParagraph,
  escapeHtml,
  renderEmailShell,
} from "../microservices/core/src/application/email/emailShell";
import {
  type Language,
  translator,
} from "../microservices/core/src/application/notifications/text/serverText";

/** Supabase's own template names. The words are `notifications:authEmail`. */
export const authEmailDefinitions = [
  { key: "confirmation", action: true },
  { key: "invite", action: true },
  { key: "magic_link", action: true },
  { key: "recovery", action: true },
  { key: "email_change", action: true },
  { key: "reauthentication", action: false },
] as const;

// This URL is replaced only after composing trusted HTML, preserving Go syntax.
const ACTION_PLACEHOLDER = "https://example.invalid/email-confirmation";

export function buildAuthEmail(
  definition: (typeof authEmailDefinitions)[number],
  expirySeconds: number,
  language: Language = "en",
) {
  if (!Number.isSafeInteger(expirySeconds) || expirySeconds <= 0)
    throw new Error("Auth expiry must be a positive integer in seconds");
  const t = translator(language);
  const subject = t(`notifications:authEmail.${definition.key}.subject`);
  const message = t(`notifications:authEmail.${definition.key}.message`);
  const action = definition.action
    ? t(`notifications:authEmail.${definition.key}.action`)
    : null;
  const time =
    expirySeconds % 3600 === 0
      ? t("notifications:authEmail.hours", { count: expirySeconds / 3600 })
      : expirySeconds % 60 === 0
        ? t("notifications:authEmail.minutes", { count: expirySeconds / 60 })
        : t("notifications:authEmail.seconds", { count: expirySeconds });
  const expiryText = definition.action
    ? t("notifications:authEmail.linkExpires", { time })
    : t("notifications:authEmail.codeExpires", { time });
  const ignore = t("notifications:authEmail.ignore");
  const help = t("notifications:authEmail.help", { email: EMAIL_SUPPORT });
  const content = `<h1 style="margin:0 0 20px;font-size:28px;line-height:36px;">${escapeHtml(subject)}</h1>${emailParagraph(message)}${
    action
      ? `${emailButton(action, ACTION_PLACEHOLDER)}${emailParagraph(t("notifications:authEmail.copyLink"))}<p style="margin:0 0 20px;font-size:16px;line-height:26px;word-break:break-all;"><a href="${ACTION_PLACEHOLDER}" style="color:#002c62;">${ACTION_PLACEHOLDER}</a></p>`
      : '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td bgcolor="#f1ece2" style="background-color:#f1ece2;border-radius:7px;padding:20px 12px;font-size:32px;line-height:44px;font-weight:700;letter-spacing:4px;text-align:center;">{{ .Token }}</td></tr></table>'
  }${emailParagraph(expiryText)}${emailParagraph(ignore)}${emailParagraph(help)}`;
  return {
    subject,
    html: renderEmailShell({ title: subject, bodyHtml: content, language })
      .replace("<!DOCTYPE html>", "<!doctype html>")
      .replaceAll(ACTION_PLACEHOLDER, "{{ .ConfirmationURL }}"),
    text: [
      subject,
      message,
      action
        ? `${action}: {{ .ConfirmationURL }}`
        : t("notifications:authEmail.code", { code: "{{ .Token }}" }),
      expiryText,
      ignore,
      help,
      emailFooterText(undefined, language),
    ].join("\n\n"),
  };
}

/**
 * One template for both languages: German for an account whose user metadata
 * has `language: "de"`, English for everyone else. `printf` turns a missing
 * value into text, so the comparison can't fail and stop the email.
 */
export const eitherLanguage = (german: string, english: string) =>
  `{{ if eq (printf "%v" .Data.language) "de" }}${german}{{ else }}${english}{{ end }}`;

/**
 * Per template: the English (`<key>.html`, `.txt`), the German to review
 * (`<key>.de.html`, `.de.txt`), and the one to paste once German is released
 * (`<key>.both.html`). `subjects.both.txt` has their subject lines.
 */
export async function authTemplateFiles(
  expirySeconds: number,
): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  const subjects: string[] = [];
  for (const definition of authEmailDefinitions) {
    const english = buildAuthEmail(definition, expirySeconds);
    const german = buildAuthEmail(definition, expirySeconds, "de");
    const [enHtml, deHtml] = await Promise.all(
      [english, german].map((mail) => format(mail.html, { parser: "html" })),
    );
    files[`${definition.key}.html`] = enHtml!;
    files[`${definition.key}.txt`] = `${english.text}\n`;
    files[`${definition.key}.de.html`] = deHtml!;
    files[`${definition.key}.de.txt`] = `${german.text}\n`;
    files[`${definition.key}.both.html`] =
      `${eitherLanguage(deHtml!, enHtml!)}\n`;
    subjects.push(
      `${definition.key}: ${eitherLanguage(german.subject, english.subject)}`,
    );
  }
  files["subjects.both.txt"] = `${subjects.join("\n")}\n`;
  return files;
}

export async function generateAuthTemplates(root: string) {
  const config = await readFile(resolve(root, "supabase/config.toml"), "utf8");
  const expiry = Number(config.match(/^otp_expiry\s*=\s*(\d+)\s*$/m)?.[1]);
  const directory = resolve(root, "supabase/templates");
  await mkdir(directory, { recursive: true });
  for (const [name, content] of Object.entries(await authTemplateFiles(expiry)))
    await writeFile(resolve(directory, name), content);
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await generateAuthTemplates(fileURLToPath(new URL("../", import.meta.url)));
  console.log(
    "Generated six Auth templates in English, German and both; no messages sent.",
  );
}
