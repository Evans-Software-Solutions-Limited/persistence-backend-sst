import { existsSync, globSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { languageEnvironment } from "../../infra/languageFlag";

/**
 * PER-246: everything that writes to people asks which language to use, and
 * every function that runs such code gets the same switch.
 */
const root = resolve(import.meta.dirname, "../..");
const source = join(root, "microservices/core/src");
const read = (file: string) => readFileSync(file, "utf8");
/** The one place the server calls languageToUse(). */
const LANGUAGE = join(
  source,
  "application/notifications/text/recipientLanguage.ts",
);

/** The core files an entry point loads, following its imports. */
function loadedBy(entry: string): Set<string> {
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const [, path] of read(file).matchAll(
      /(?:from|import|import\()\s*"(\.[^"]+)"/g,
    )) {
      const base = resolve(dirname(file), path!);
      const found = [`${base}.ts`, join(base, "index.ts")].find(existsSync);
      if (found) visit(found);
    }
  };
  visit(entry);
  return seen;
}

/** Each function in infra/, with the settings written beside its handler. */
const functions = readdirSync(join(root, "infra"))
  .filter((file) => file.endsWith(".ts"))
  .flatMap((file) => {
    const text = read(join(root, "infra", file));
    return [
      ...text.matchAll(/handler: "microservices\/core\/src\/(\w+)\.handler"/g),
    ].map((match) => {
      let depth = 0;
      let end = match.index;
      for (; depth >= 0 && end < text.length; end++)
        depth += { "{": 1, "}": -1 }[text[end]!] ?? 0;
      return { file, name: match[1]!, settings: text.slice(match.index, end) };
    });
  });

/** Loads code that can write to someone, but never runs it. */
const SENDS_NOTHING: Record<string, string> = {
  accountPurgeCron: "Deletes accounts, and their users in Stream.",
  togetherSocket: "Live workouts: only asks social/ who is friends with whom.",
  togetherWorker: "Live workouts: only asks social/ who is friends with whom.",
};

describe("the language switch", () => {
  it("is empty in production and on everywhere else", () => {
    const value = (stage: string) =>
      languageEnvironment(stage).SHOW_UNRELEASED_LANGUAGES;
    expect(value("production")).toBe("");
    expect(value("staging")).toBe("1");
    expect(value("brad")).toBe("1");
  });

  it("is set in one place", () => {
    const setters = readdirSync(join(root, "infra")).filter(
      (file) =>
        file.endsWith(".ts") &&
        /(?<!VITE_)SHOW_UNRELEASED_LANGUAGES:/.test(
          read(join(root, "infra", file)),
        ),
    );
    expect(setters).toEqual(["languageFlag.ts"]);
  });

  it("finds every function", () => {
    expect(functions.length).toBeGreaterThanOrEqual(13);
  });

  it.each(functions)("reaches $name ($file) if it can send", (fn) => {
    const canSend = loadedBy(join(source, `${fn.name}.ts`)).has(LANGUAGE);
    const has = fn.settings.includes("...languageEnvironment($app.stage)");
    expect(has).toBe(canSend && !(fn.name in SENDS_NOTHING));
  });
});

/** English on purpose: offers sold only in the UK, and mail to our own team. */
const ENGLISH_ONLY = [
  "founding/foundingClaimService.ts",
  "founding/foundingGrantService.ts",
  "leads/leadsRoutes.ts",
  "stripe/eventHandlers/checkoutSessionCompleted.ts",
  "vouchers/voucherService.ts",
];
/** They pass on words that were already chosen. */
const PASSES_ON = [
  "coaching/scheduler/jobs/clientWorkouts.ts",
  // PER-266: the guard every marketing email goes through. Its caller
  // writes the email, in the reader's language.
  "emailUpdates/sendMarketingEmail.ts",
  "leads/resendClient.ts",
  "notifications/push/notificationDispatcher.ts",
  "streaks/notifier.ts",
];

describe("everything that sends", () => {
  const application = join(source, "application");
  const senders = globSync("**/*.ts", { cwd: application })
    .filter((file) => !file.includes("__tests__") && !/\.test\.ts$/.test(file))
    .filter((file) =>
      /\bsendEmail\b|\b(createAndDispatch|dispatchExisting|refreshUnread|notifier\.notify)\(|otificationRepository(\(\))?\s*\.create\(|notificationRepo\.create\(|insert\(notifications\)/.test(
        read(join(application, file)),
      ),
    )
    .map((file) => relative(".", file))
    .sort();

  it("is found", () => {
    expect(senders.length).toBeGreaterThan(20);
    for (const file of [...ENGLISH_ONLY, ...PASSES_ON])
      expect(senders).toContain(file);
  });

  it.each(senders.filter((f) => ![...ENGLISH_ONLY, ...PASSES_ON].includes(f)))(
    "%s takes its words from a template or the reader's language",
    (file) => {
      expect(read(join(application, file))).toMatch(
        /notifications\/text\/|\/text\/(notificationText|recipientLanguage)|\bNotice\(|eventNotice/,
      );
    },
  );
});
