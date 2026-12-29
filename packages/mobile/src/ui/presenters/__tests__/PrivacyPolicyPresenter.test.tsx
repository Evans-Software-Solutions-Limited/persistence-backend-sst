import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { PrivacyPolicyPresenter } from "../PrivacyPolicyPresenter";

/**
 * The in-app policy must stay content-identical to the hosted one at
 * `packages/web/src/pages/Privacy.tsx`. These assertions pin the claims that
 * carry legal weight — the ones that were WRONG in the legacy port (age floor,
 * missing legal bases) or that would be an Art 5(1)(a) accuracy breach if they
 * drifted from what the code actually does (meal-photo retention, the 30-day
 * deletion window). If a change here fails these, change the hosted policy in
 * the same PR rather than loosening the test.
 */
describe("PrivacyPolicyPresenter", () => {
  it("renders the header title and last-updated line", () => {
    const { getByText } = renderWithTheme(
      <PrivacyPolicyPresenter onBack={jest.fn()} />,
    );
    expect(getByText("Privacy Policy")).toBeTruthy();
    expect(getByText("Last Updated: 29 December 2026")).toBeTruthy();
  });

  it("renders all fourteen section titles verbatim", () => {
    const { getByText } = renderWithTheme(
      <PrivacyPolicyPresenter onBack={jest.fn()} />,
    );
    expect(getByText("1. Who we are")).toBeTruthy();
    expect(getByText("2. Who can use Persistence")).toBeTruthy();
    expect(getByText("3. Information we collect")).toBeTruthy();
    expect(getByText("4. How we use your information")).toBeTruthy();
    expect(
      getByText("5. AI features and what they do with your data"),
    ).toBeTruthy();
    expect(getByText("6. Legal bases for using your data")).toBeTruthy();
    expect(getByText("7. Sharing data with your coach")).toBeTruthy();
    expect(getByText("8. Third-party services")).toBeTruthy();
    expect(
      getByText("9. Where your data is stored and international transfers"),
    ).toBeTruthy();
    expect(getByText("10. How we protect your data")).toBeTruthy();
    expect(getByText("11. Data retention")).toBeTruthy();
    expect(getByText("12. Your rights")).toBeTruthy();
    expect(getByText("13. Changes to this policy")).toBeTruthy();
    expect(getByText("14. Contact us")).toBeTruthy();
  });

  it("states the 13+ age floor, the under-13 route, and the under-18 coach warning", () => {
    const { getByText } = renderWithTheme(
      <PrivacyPolicyPresenter onBack={jest.fn()} />,
    );
    // 13 is the UK statutory age (DPA 2018 s.9). The 9+ App Store content rating
    // means children are likely to use this, so the under-18 coach-sharing
    // warning is load-bearing.
    expect(
      getByText(/Persistence is intended for users aged 13 or over/),
    ).toBeTruthy();
    expect(
      getByText(/an account belongs to\s+someone under 13, we will delete it/),
    ).toBeTruthy();
    expect(
      getByText(/If you are under 18, please talk to a parent/),
    ).toBeTruthy();
  });

  it("carries no trace of the superseded legacy copy", () => {
    const { queryByText } = renderWithTheme(
      <PrivacyPolicyPresenter onBack={jest.fn()} />,
    );
    // The legacy port named analytics providers we do not use. (Its floor was
    // also 13, which is where we have deliberately landed again — so the stale
    // marker to guard against is the intermediate 16, asserted below.)
    expect(queryByText(/analytics providers/)).toBeNull();
    expect(queryByText("Last Updated: January 2025")).toBeNull();
    // The 16+ floor was replaced by 13+ (Brad, 2026-08-03).
    expect(queryByText(/aged 16 or over/)).toBeNull();
    // Blanket "we do not use it for advertising" dropped in sync with the web
    // copy (spec-30 R3.7) — now scoped: app data is never used for advertising
    // / sent to Meta, but the CAPI measures WEBSITE conversions.
    expect(queryByText(/we do not use it for advertising/)).toBeNull();
    expect(
      queryByText(
        /never use your workouts, nutrition, progress or health data for advertising/,
      ),
    ).toBeTruthy();
  });

  it("covers religious belief, not just health, under Article 9", () => {
    const { getAllByText, getByText } = renderWithTheme(
      <PrivacyPolicyPresenter onBack={jest.fn()} />,
    );
    // `nutrition_preferences.dietary_patterns` permits 'halal' and 'kosher',
    // which reveal RELIGIOUS BELIEF — a separate Art 9(1) category from health,
    // so a basis worded only around health would not reach it.
    // Stated TWICE by design: once where the data is listed as collected, once
    // in the Art 9(2)(a) basis. Both are load-bearing.
    expect(getAllByText(/religious or philosophical belief/).length).toBe(2);
    expect(getByText(/Food preferences/)).toBeTruthy();
  });

  it("discloses the narrow consent-gated Meta mobile attribution boundary", () => {
    const { getByText } = renderWithTheme(
      <PrivacyPolicyPresenter onBack={jest.fn()} />,
    );
    expect(getByText(/optional, consent-based measurement/)).toBeTruthy();
    expect(getByText(/withdraw consent in Privacy Settings/)).toBeTruthy();
  });

  it("discloses Health Connect alongside Apple Health", () => {
    const { getByText } = renderWithTheme(
      <PrivacyPolicyPresenter onBack={jest.fn()} />,
    );
    expect(
      getByText(/data read from Apple\s+Health or Health Connect/),
    ).toBeTruthy();
  });

  it("PER-239: coach sharing is chosen per area, and Sleep and heart data is one optional area", () => {
    const { getByText, queryByText } = renderWithTheme(
      <PrivacyPolicyPresenter onBack={jest.fn()} />,
    );
    // The old fixed list said sleep, heart rate and steps are never shared.
    expect(queryByText(/never shared/)).toBeNull();
    expect(
      getByText(/You choose separately for each coach, one area at a time:/),
    ).toBeTruthy();
    for (const area of [
      "Workouts and records:",
      "Food and calories:",
      "Weight and body:",
      "Habits and steps:",
      "Progress photos:",
      "Sleep and heart data:",
    ]) {
      expect(getByText(new RegExp(`^• ${area}`))).toBeTruthy();
    }
    expect(
      getByText(/your goals, your habits and your daily steps\./),
    ).toBeTruthy();
    expect(
      getByText(/your resting heart rate, for up to\s+the last four weeks\./),
    ).toBeTruthy();
    expect(getByText(/Every area starts switched off\./)).toBeTruthy();
    expect(getByText(/the change applies straight away/)).toBeTruthy();
    expect(
      getByText(/We also keep a record of when a coach viewed your\s+data,/),
    ).toBeTruthy();
  });

  it("PER-242: says where to change what a coach sees", () => {
    const { getByText, queryByText } = renderWithTheme(
      <PrivacyPolicyPresenter onBack={jest.fn()} />,
    );
    expect(
      getByText(/change what a coach sees at any time from Train › Plan,/),
    ).toBeTruthy();
    expect(queryByText(/Coach tab/)).toBeNull();
  });

  it("names all four legal bases with their Article references", () => {
    const { getByText } = renderWithTheme(
      <PrivacyPolicyPresenter onBack={jest.fn()} />,
    );
    expect(
      getByText(/Performance of a contract \(Article 6\(1\)\(b\)\)/),
    ).toBeTruthy();
    expect(getByText(/Explicit consent \(Article 9\(2\)\(a\)\)/)).toBeTruthy();
    expect(
      getByText(/Legitimate interests \(Article 6\(1\)\(f\)\)/),
    ).toBeTruthy();
    expect(getByText(/Legal obligation \(Article 6\(1\)\(c\)\)/)).toBeTruthy();
  });

  it("states that submitted images and text are not stored, nor used for training", () => {
    const { getByText } = renderWithTheme(
      <PrivacyPolicyPresenter onBack={jest.fn()} />,
    );
    // Backed by the implementation: the estimate handlers take the image/text as
    // a request-body payload, forward it to Bedrock and persist nothing — there
    // is no meal-photo bucket and `ai_usage_log` stores sizes only.
    expect(
      getByText(/We do not store the images and text you submit/),
    ).toBeTruthy();
    expect(
      getByText(/nothing you send is used to train AI models/),
    ).toBeTruthy();
  });

  it("discloses every AI path, including the STORED coach summary", () => {
    const { getByText, getAllByText } = renderWithTheme(
      <PrivacyPolicyPresenter onBack={jest.fn()} />,
    );
    // A policy naming only the photo path would be an Art 13(1)(c) gap: text
    // food logging, recipe extraction, Loadout remap and the coach summary all
    // reach Bedrock too, and the coach summary is the one output PERSISTED
    // (`client_ai_summaries`), so it must be called out as such.
    expect(getByText(/Food logging from a description/)).toBeTruthy();
    expect(getByText(/Recipes from a photo/)).toBeTruthy();
    expect(getByText(/Equipment scanning and workout adaptation/)).toBeTruthy();
    expect(getByText(/the summary that comes back is stored/)).toBeTruthy();
    // Mealprint (#350) landed on main mid-review with a mounted, live
    // `POST /nutrition/ai/meal-suggest`. It was undisclosed until the rebase.
    expect(getByText(/Meal suggestions/)).toBeTruthy();
    // Plan generation + single-meal swap (spec-26 Phase 2) are new AI paths
    // mounted live; disclosing them keeps the policy off an Art 13(1)(c) gap.
    expect(getByText(/Meal plans/)).toBeTruthy();
    // ⚠ `getByText` (singular) now that TWO bullets carry the server-side
    // shortlist promise. `getAllByText` asserts both without ambiguity — a plain
    // `getByText` throws "multiple elements", which is what caught the missing
    // plan disclosure here in the first place.
    expect(
      getAllByText(/applied on our\s+servers to build that shortlist/),
    ).toHaveLength(2);
    // Teardown DELETES the summaries now — the policy must not imply they only
    // become inaccessible, because reconnecting used to revive them.
    expect(
      getByText(/nothing\s+reappears if you later reconnect/),
    ).toBeTruthy();
  });

  it("does NOT claim AI on the recipe-import-from-link path", () => {
    const { getByText } = renderWithTheme(
      <PrivacyPolicyPresenter onBack={jest.fn()} />,
    );
    // `recipesImportHandler` is deterministic Schema.org ld+json scraping — no
    // Bedrock anywhere in recipes/services. Sweeping it into the AI section
    // claimed processing that does not happen, AND its `recipes.source_url` IS
    // persisted, which the blanket not-stored sentence contradicted.
    expect(
      getByText(/Importing a recipe from a link does not involve AI/),
    ).toBeTruthy();
    expect(getByText(/the site you named sees a request from us/)).toBeTruthy();
    expect(
      getByText(/the link to any recipe you imported, which we/),
    ).toBeTruthy();
  });

  it("claims the 12-month window now that a nightly sweep enforces it", () => {
    const { getAllByText, getByText } = renderWithTheme(
      <PrivacyPolicyPresenter onBack={jest.fn()} />,
    );
    // Mirrors the web suite. The firm ceiling is publishable only because
    // `dataRetentionSweep` runs on the nightly `accountPurgeCron`; remove that
    // and these claims must be softened again. The provider webhook-event tables
    // are still never pruned, so "at least six years" stays a floor.
    expect(getAllByText(/deleted automatically each night/i).length).toBe(2);
    expect(getByText(/at least six years from the/)).toBeTruthy();
  });

  it("discloses grant and optional-contribution retention", () => {
    const { getByText } = renderWithTheme(
      <PrivacyPolicyPresenter onBack={jest.fn()} />,
    );
    expect(getByText("Last Updated: 29 December 2026")).toBeTruthy();
    expect(
      getByText(/Administrative access grants and contributions/),
    ).toBeTruthy();
    expect(
      getByText(/A contribution is not required for a grant/),
    ).toBeTruthy();
    expect(getByText(/account link itself is removed/)).toBeTruthy();
  });

  it("states the 30-day deletion window and that restore needs confirming", () => {
    const { getByText } = renderWithTheme(
      <PrivacyPolicyPresenter onBack={jest.fn()} />,
    );
    expect(
      getByText(/scheduled for permanent deletion 30 days later/),
    ).toBeTruthy();
    // Signing in alone is NOT sufficient — the restore screen requires an
    // explicit confirm that calls POST /account/restore.
    expect(
      getByText(/signing back in and confirming when prompted/),
    ).toBeTruthy();
  });

  it("states that the consent record and coach access log die with the account", () => {
    const { getByText } = renderWithTheme(
      <PrivacyPolicyPresenter onBack={jest.fn()} />,
    );
    // Both tables are ON DELETE CASCADE off `profiles`, so this is accurate and
    // must not regress into the vaguer "retained for N years" framing.
    expect(getByText(/are deleted along with your account/)).toBeTruthy();
  });

  it("fires onBack when the header back affordance is tapped", () => {
    const onBack = jest.fn();
    const { getByTestId } = renderWithTheme(
      <PrivacyPolicyPresenter onBack={onBack} />,
    );
    fireEvent.press(getByTestId("privacy-policy-back"));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("surfaces the support email so rights are exercisable", () => {
    const { getAllByText } = renderWithTheme(
      <PrivacyPolicyPresenter onBack={jest.fn()} />,
    );
    // Appears in the under-13 route, the transfers section and Contact us.
    const matches = getAllByText(/admin@evans-software-solutions\.com/);
    expect(matches.length).toBeGreaterThanOrEqual(3);
  });

  it("PER-104 / PER-246: names who runs the AI, how long it keeps data, and the consent to translate", () => {
    const { getByText, queryByText } = renderWithTheme(
      <PrivacyPolicyPresenter onBack={jest.fn()} />,
    );
    for (const text of [
      /our AI\s+provider, Anthropic \(Claude\)/,
      /Anthropic deletes what we send, and what it sends back, within 30\s+days/,
      /only if you, the client, give your explicit\s+consent/,
      /up to 100 of the most recent messages/,
      /described in section 5, and the translation in section 7, are\s+carried out by Anthropic/,
      /You can withdraw at any time in Settings, under Language/,
      /stored by\s+Stream, which may process them in the United States/,
    ]) {
      expect(getByText(text)).toBeTruthy();
    }
    // AI no longer runs on AWS, and no gap in the draft may ship.
    expect(queryByText(/UK or EEA regions/)).toBeNull();
    expect(queryByText(/TO CONFIRM/)).toBeNull();
  });

  it("covers marketing email: asked for, recorded, and stopped at any time", () => {
    const { getByText } = renderWithTheme(
      <PrivacyPolicyPresenter onBack={jest.fn()} />,
    );
    // The same paragraph as the website copy.
    expect(
      getByText(
        /If you ask for Persistence updates by email, on our website or where\s+the app offers the choice/,
      ),
    ).toBeTruthy();
    expect(
      getByText(
        /keep your address on record\s+only so that we do not email you again/,
      ),
    ).toBeTruthy();
    expect(
      getByText(/Resend — email delivery and list management/),
    ).toBeTruthy();
  });
});
