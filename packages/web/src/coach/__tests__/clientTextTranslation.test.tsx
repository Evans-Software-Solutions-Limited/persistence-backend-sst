import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  FormResponse,
  TextTranslation,
  TranslationConsent,
} from "../api/types";
import { ClientWeekPanel } from "../chat/ClientWeekPanel";
import { weekRows } from "../chat/clientWeek";
import { ClientPage } from "../clients/ClientPage";
import { CheckInSection } from "../clients/sections/OverviewSections";
import { compareRows } from "../lib/forms";
import { NotificationsContainer } from "../notifications/NotificationsContainer";
import {
  CLIENT_ID,
  ROSTER,
  fakeApi,
  renderCoach,
  response,
  setOnline,
} from "./helpers";
import {
  NOW,
  event,
  fakeNotificationsApi,
  feedPage,
} from "./notificationsFixtures";

/**
 * PER-246: what a client typed, in their coach's language, in the four places
 * the website shows it. The "off" snapshots were recorded from the screens as
 * they were before translation: a change there is a change for every coach.
 */

const tr = (id: string, text: string): TextTranslation => ({
  id,
  text,
  sourceLanguage: "de",
});

const checkIn = (
  id: string,
  submittedAt: string,
  [stress, pain]: [string, string],
  answers: Record<string, TextTranslation> | null,
): FormResponse =>
  response({
    id,
    submittedAt,
    answers: { stress, pain: { value: true, details: pain }, sleep: 7 },
    version: {
      id: "v",
      version: 1,
      questions: [
        { id: "stress", type: "short_text", prompt: "Stress", required: true },
        {
          id: "pain",
          type: "yes_no",
          prompt: "Any pain?",
          required: true,
          detailsIfYes: true,
        },
        { id: "sleep", type: "number", prompt: "Sleep", required: true },
      ],
    },
    ...(answers ? { translations: { answers } } : {}),
  });

const latest = (on: boolean) =>
  checkIn(
    "resp-1",
    "2026-11-22T10:14:00.000Z",
    ["Viel Arbeit", "Linkes Knie"],
    on
      ? { stress: tr("t1", "Lots of work"), pain: tr("t2", "Left knee") }
      : null,
  );
const earlier = (on: boolean) =>
  checkIn(
    "resp-0",
    "2026-11-15T10:00:00.000Z",
    ["Ruhig", "Rücken"],
    on ? { stress: tr("t3", "Calm") } : null,
  );

const consent = (
  state: TranslationConsent["state"],
  clientId = CLIENT_ID,
): TranslationConsent => ({
  relationshipId: "rel-1",
  role: "coach",
  other: { id: clientId, name: "Sam Patel", language: "de" },
  differs: true,
  state,
  since: null,
});
/** What the client has agreed to (H9). By default, everything on this page. */
let consents: TranslationConsent[] = [];
const agreed = () => ({
  translationConsents: vi.fn().mockResolvedValue(consents),
});

const withCheckIns = (on: boolean) =>
  fakeApi({
    ...agreed(),
    responses: vi.fn().mockResolvedValue({
      data: [latest(on), earlier(on)],
      nextCursor: null,
    }),
  });

interface Place {
  name: string;
  original: string;
  translated: string;
  /** With the page in German, when our own words around it change. */
  inGerman: string;
  show(on: boolean): Promise<HTMLElement>;
}

const PLACES: Place[] = [
  {
    name: "Check-ins tab",
    original: "“Viel Arbeit”",
    translated: "“Lots of work”",
    inGerman: "„Viel Arbeit“",
    show: async (on) => {
      renderCoach(<ClientPage />, {
        route: `/coach/clients/${CLIENT_ID}/check-ins`,
        path: "/coach/clients/:clientId/:tab?",
        api: withCheckIns(on),
      });
      const cell = await screen.findByText("Stress");
      return cell.closest<HTMLElement>(".cmp")!;
    },
  },
  {
    name: "Overview, latest check-in",
    original: "“Viel Arbeit”",
    translated: "“Lots of work”",
    inGerman: "„Viel Arbeit“",
    show: async (on) => {
      const { container } = renderCoach(
        <CheckInSection
          clientId={CLIENT_ID}
          state={{ kind: "ready", data: [latest(on)] }}
          clientFirst="Sam"
          link={{ label: "All check-ins", to: "/check-ins" }}
          settingsHref="/settings"
        />,
        { route: "/", path: "/", api: fakeApi(agreed()) },
      );
      return container;
    },
  },
  {
    name: "This week, beside the chat",
    original: "“Linkes Knie”",
    translated: "“Left knee”",
    inGerman: "„Linkes Knie“",
    show: async (on) => {
      const now = new Date("2026-11-23T10:00:00.000Z").getTime();
      const { container } = renderCoach(
        <ClientWeekPanel
          clientId={CLIENT_ID}
          name="Sam Patel"
          rows={weekRows(ROSTER.data[0]!, null, latest(on), now)}
        />,
        { route: "/", path: "/", api: fakeApi(agreed()) },
      );
      return container;
    },
  },
  {
    name: "Notifications, a workout's note",
    original: "Tue 18:30 · rated 4/5 · “Rücken gezwickt”",
    translated: "Tue 18:30 · rated 4/5 · “Tweaked my back”",
    inGerman: "Di 18:30 · bewertet mit 4/5 · „Rücken gezwickt“",
    show: async (on) => {
      const done = event({
        id: "e-2",
        kind: "workout_completed",
        payload: {
          workoutName: "Upper B",
          rating: 4,
          note: "Rücken gezwickt",
        },
        occurredAt: new Date(2026, 10, 24, 18, 30).toISOString(),
        actionable: false,
        ...(on ? { translations: { note: tr("n", "Tweaked my back") } } : {}),
      });
      renderCoach(<NotificationsContainer now={() => NOW} />, {
        route: "/coach/notifications",
        path: "/coach/notifications",
        api: fakeApi(agreed()),
        notifications: fakeNotificationsApi({
          feed: vi.fn().mockResolvedValue(feedPage({ data: [done] })),
        }),
      });
      const facts = await screen.findAllByText(/18:30/);
      return facts[0]!.closest<HTMLElement>(".nt-qtx")!;
    },
  },
];

beforeEach(() => {
  consents = [consent("on")];
  localStorage.clear();
  setOnline(true);
});
afterEach(() => {
  cleanup();
  act(() => setCurrentLanguage("en"));
});

describe.each(PLACES)("$name", (place) => {
  it("off, it is exactly as before", async () => {
    consents = [];
    const shown = await place.show(false);
    expect(within(shown).getByText(place.original)).toBeTruthy();
    expect(shown.outerHTML).toMatchSnapshot();
  });

  it("shows the translation with its line, one press from the client's words", async () => {
    const at = within(await place.show(true));
    expect(await at.findByText(place.translated)).toBeTruthy();
    expect(at.queryByText(place.original)).toBeNull();
    // The line is never missing beside a translation.
    expect(at.getAllByText("Translated from German").length).toBeGreaterThan(0);
    fireEvent.click(at.getAllByRole("button", { name: "Show original" })[0]!);
    expect(at.getByText(place.original)).toBeTruthy();
    expect(at.queryByText(place.translated)).toBeNull();
    fireEvent.click(
      at.getAllByRole("button", { name: "Show translation" })[0]!,
    );
    expect(at.getByText(place.translated)).toBeTruthy();
    // Reporting is in the app only.
    expect(at.queryByText(/report/i)).toBeNull();
  });

  it("not agreed: their words, and that they aren't translated (H9)", async () => {
    consents = [consent("off")];
    const at = within(await place.show(true));
    expect((await at.findAllByText("Not translated")).length).toBeGreaterThan(
      0,
    );
    expect(at.getByText(place.original)).toBeTruthy();
    expect(at.queryByText(place.translated)).toBeNull();
    // Only the client can turn it on: nothing to press here.
    expect(at.queryByRole("button", { name: /translat|original/i })).toBeNull();
  });

  it("another client's agreement, or none we know of, shows just their words", async () => {
    for (const known of [[consent("on", "someone-else")], []]) {
      consents = known;
      const shown = await place.show(true);
      await act(async () => {});
      const at = within(shown);
      expect(at.getByText(place.original)).toBeTruthy();
      expect(at.queryByText(place.translated)).toBeNull();
      expect(at.queryByText("Not translated")).toBeNull();
      cleanup();
    }
  });

  it("in the client's own language, their words and no line", async () => {
    await loadLanguage("de");
    act(() => setCurrentLanguage("de"));
    const at = within(await place.show(true));
    expect(at.getByText(place.inGerman)).toBeTruthy();
    expect(at.queryByText(/übersetzt/i)).toBeNull();
  });
});

describe("compareRows with translations", () => {
  it("words a translation like the answer, on the side it belongs to", () => {
    const rows = compareRows(latest(true), earlier(true));
    expect(rows[0]).toMatchObject({
      now: "“Viel Arbeit”",
      nowTranslation: { id: "t1", text: "“Lots of work”" },
      before: "“Ruhig”",
      beforeTranslation: { id: "t3", text: "“Calm”" },
    });
    expect(rows[1]).toMatchObject({
      now: "Yes: Linkes Knie",
      nowTranslation: { text: "Yes: Left knee" },
      before: "Yes: Rücken",
    });
    // Not translated yet: it shows as written.
    expect(rows[1]).not.toHaveProperty("beforeTranslation");
    expect(rows[2]).not.toHaveProperty("nowTranslation");
  });
});
