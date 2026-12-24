import { act, cleanup, render, screen } from "@testing-library/react";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { CoachApiError } from "../api/coachApi";
import { AddFormDialog } from "../checkins/CheckinsTab";
import { DeclarationDialog } from "../invite/DeclarationDialog";
import { InviteStepView } from "../invite/InviteStep";
import { declarationText, declarationTextHash } from "../lib/declaration";
import { replyResolver } from "../lib/replyForm";
import { CoachSetPasswordView } from "../shell/CoachPasswordReset";
import { LoadError, Loading, OfflineBanner, Steps } from "../ui/parts";

/** PER-246: sign-in, invite, declaration and check-in text in German. */

beforeAll(() => loadLanguage("de"));
afterEach(() => {
  cleanup();
  setCurrentLanguage("en");
});
const switchTo = (language: "en" | "de") =>
  act(() => setCurrentLanguage(language));

/** The hash coaches have confirmed under `DECLARATION_VERSION` 2026-11-v1. */
const ENGLISH_HASH =
  "9df5443436cf4f36b479ff4130cfdb6807acd892e2df82d88a3df665fd4c9bad";

const dialog = () => (
  <DeclarationDialog
    busy={false}
    error={null}
    onConfirm={() => {}}
    onClose={() => {}}
  />
);
/** The text on screen, laid out as `declarationText` lays it out. */
const shownDeclaration = () => {
  const root = screen.getByRole("dialog");
  const all = (selector: string) =>
    [...root.querySelectorAll(selector)].map((e) => e.textContent ?? "");
  const [intro, footnote] = all("p");
  return [
    all("h2")[0],
    intro,
    ...all("li").map((p) => `- ${p}`),
    footnote,
  ].join("\n");
};

describe("the coach declaration", () => {
  it("keeps the English text and hash exactly", async () => {
    render(dialog());
    expect(shownDeclaration()).toBe(declarationText());
    expect(await declarationTextHash()).toBe(ENGLISH_HASH);
  });

  it("hashes the German text the coach sees", async () => {
    render(dialog());
    switchTo("de");
    const shown = shownDeclaration();
    expect(shown).toMatch(/^Bevor du Kunden einlädst\n/);
    expect(shown.split("\n- ")).toHaveLength(6);
    expect(screen.getByText("Jetzt nicht")).toBeTruthy();
    const hash = await declarationTextHash();
    expect(hash).toBe(await declarationTextHash(shown));
    expect(hash).not.toBe(ENGLISH_HASH);
  });
});

describe("shared parts in German", () => {
  it("names the steps, the loading and retry text and the offline banner", () => {
    switchTo("de");
    render(
      <>
        <Steps current={2} />
        <Loading />
        <LoadError message="x" onRetry={() => {}} />
        <OfflineBanner subject="Sam" asOf="09:14" />
      </>,
    );
    expect(screen.getByRole("list", { name: "Schritte" }).textContent).toBe(
      "Wer2Einrichten3Einladen",
    );
    expect(screen.getByText("Wird geladen …")).toBeTruthy();
    expect(screen.getByRole("button").textContent).toBe("Erneut versuchen");
    expect(screen.getByText("Offline · Sam mit Stand 09:14")).toBeTruthy();
  });

  it("counts a form's questions", () => {
    switchTo("de");
    const form = (id: string, n: number) => ({
      id,
      title: id,
      version: { questions: Array.from({ length: n }, () => ({})) },
    });
    render(
      <AddFormDialog
        clientFirst="Sam"
        forms={[form("a", 1), form("b", 2)] as never}
        onPick={() => {}}
        onClose={() => {}}
      />,
    );
    expect(screen.getByText("1 Frage")).toBeTruthy();
    expect(screen.getByText("2 Fragen")).toBeTruthy();
  });

  it("changes the invite step, with its day count, while it is open", () => {
    const noop = () => {};
    const view = (daysLeft: number) => (
      <MemoryRouter>
        <InviteStepView
          clientFirst="Sam"
          backTo={{ to: "/", label: "x" }}
          code="LN4Q8T"
          state="active"
          daysLeft={daysLeft}
          email={null}
          mailtoHref={null}
          ready={[]}
          copied={false}
          busy={false}
          offline={false}
          error={null}
          onCopyLink={noop}
          onIssue={noop}
          onPreview={noop}
          onBack={noop}
          onDone={noop}
        />
      </MemoryRouter>
    );
    const { rerender } = render(view(3));
    expect(screen.getByText(/expires in 3 days$/)).toBeTruthy();
    switchTo("de");
    expect(screen.getByText(/läuft in 3 Tagen ab$/)).toBeTruthy();
    expect(screen.getByRole("heading").textContent).toBe("Sam einladen");
    rerender(view(1));
    expect(screen.getByText(/läuft in 1 Tag ab$/)).toBeTruthy();
  });
});

describe("messages made when they happen", () => {
  const replyError = async (reply: string) =>
    (
      await replyResolver({ reply }, undefined, {
        fields: {},
        shouldUseNativeValidation: false,
      })
    ).errors.reply?.message;

  it("checks a reply in the language in use then", async () => {
    const long = "x".repeat(2001);
    expect(await replyError(long)).toBe(
      "Keep the reply under 2,000 characters.",
    );
    switchTo("de");
    expect(await replyError(long)).toBe(
      "Die Antwort darf höchstens 2.000 Zeichen lang sein.",
    );
    expect(await replyError("")).toBe("Schreibe eine Antwort.");
  });

  it("says the passwords differ, and follows the language", () => {
    render(
      <CoachSetPasswordView
        password="secret1"
        confirmPassword="secret2"
        onPassword={() => {}}
        onConfirmPassword={() => {}}
        onSubmit={() => {}}
        saving={false}
        saved={false}
        passwordError={null}
        confirmError={null}
        error={null}
      />,
    );
    expect(screen.getByRole("alert").textContent).toBe(
      "Passwords do not match",
    );
    switchTo("de");
    expect(screen.getByRole("alert").textContent).toBe(
      "Die Passwörter stimmen nicht überein",
    );
  });

  it("words a failed request when the error is made", () => {
    expect(new CoachApiError(500, null).message).toBe("Request failed (500)");
    switchTo("de");
    expect(new CoachApiError(500, null).message).toBe(
      "Anfrage fehlgeschlagen (500)",
    );
    expect(new CoachApiError(0, null, true).message).toBe("Du bist offline");
  });
});
