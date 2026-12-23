import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ClientsListView } from "../clients/ClientsList";
import { summaryAge, summaryRange } from "../clients/aiSummary/lib";
import { expectedRows } from "../clients/expected/lib";
import { headerMeta } from "../clients/header";
import { checkInLine, programmeLine } from "../clients/roster";
import { useAssignFromClient } from "../clients/AssignFromClient";
import {
  changeText,
  liftedText,
  musclesText,
  setsText,
} from "../training/review";
import { lastActive } from "../lib/people";
import { MusclesView } from "../training/MusclesView";
import { ROSTER, fakeApi, renderCoach } from "./helpers";
import { fakeLibraryApi } from "./libraryFixtures";
import { REVIEW } from "./trainingFixtures";

/** PER-246: the coach's client list, client page and muscle map in German. */

beforeAll(() => loadLanguage("de"));
afterEach(() => {
  cleanup();
  setCurrentLanguage("en");
});
const switchTo = (language: "en" | "de") =>
  act(() => setCurrentLanguage(language));

const NOW = new Date(2026, 10, 20, 12).getTime();

describe("the client screens in German", () => {
  it("says when a client was last active, in the list and the header", () => {
    const active = (hoursAgo: number) =>
      lastActive(new Date(NOW - hoursAgo * 3_600_000).toISOString(), NOW);
    const all = () => [0, 0.5, 2, 72, 24 * 21].map(active);
    expect(all()).toEqual(["just now", "30m", "2h", "3d", "3w"]);
    switchTo("de");
    expect(all()).toEqual([
      "gerade eben",
      "vor 30 Min.",
      "vor 2 Std.",
      "vor 3 T.",
      "vor 3 Wo.",
    ]);
    expect(headerMeta(null, null, active(2), NOW)).toBe("aktiv vor 2 Std.");
    expect(headerMeta(null, null, active(0), NOW)).toBe("aktiv gerade eben");
  });

  it("words the roster's lines, with plurals and dates", () => {
    const reviewed = {
      state: "reviewed" as const,
      at: new Date(2026, 10, 1, 9).toISOString(),
    };
    expect(checkInLine(reviewed, NOW)).toMatchObject({
      day: "1 Nov",
      text: "reviewed",
    });
    switchTo("de");
    expect(checkInLine(reviewed, NOW)).toMatchObject({
      day: "1. Nov.",
      text: "geprüft",
    });
    expect(programmeLine({ name: "Cut", week: 4, weeks: null } as never)).toBe(
      "Cut · Wo. 4",
    );
    expect([setsText(1), setsText(14)]).toEqual(["1 Satz", "14 Sätze"]);
  });

  it("writes numbers the German way", () => {
    switchTo("de");
    expect(liftedText(6400)).toBe("6,4 t");
    expect(changeText(4.2)).toBe("+4,2 %");
    expect(musclesText(["quads", "glutes"])).toBe("Quadrizeps · Gesäß");
  });

  it("counts sessions without an English ordinal", () => {
    const week = {
      workout: {
        name: "Upper B",
        programmeName: "Lean bulk",
        status: "outstanding",
        target: 4,
        done: 3,
      },
      forms: [],
    } as unknown as Parameters<typeof expectedRows>[0];
    expect(expectedRows(week)[0]!.line).toBe("4th of 4 sessions");
    switchTo("de");
    expect(expectedRows(week)[0]).toMatchObject({
      line: "4. von 4 Einheiten",
      status: { label: "Noch nicht" },
    });
  });

  it("words the header and the summary's dates", () => {
    switchTo("de");
    expect(
      headerMeta(
        "Lean bulk · Wk 6 / 12",
        { ageYears: 27, clientSince: "2026-08-03T00:00:00Z" },
        null,
        NOW,
      ),
    ).toBe("27 Jahre · Lean bulk Woche 6 von 12 · dabei seit Aug");
    expect(summaryRange("2026-10-27")).toBe("21.–27. Okt.");
    expect(summaryRange("2026-11-03")).toBe("28. Okt.–3. Nov.");
    expect(
      summaryAge("2026-11-20T00:00:00Z", Date.parse("2026-11-20T03:00Z")),
    ).toBe("vor 3 Std.");
  });

  it("changes an open list and muscle map with the language", () => {
    render(
      <MemoryRouter>
        <ClientsListView
          invited={[]}
          active={[]}
          activeCount={1}
          seatLimit={20}
          busyId={null}
          error={null}
          offlineAsOf={null}
          onResend={() => {}}
        />
        <MusclesView
          place="training"
          state={{ kind: "ready", review: REVIEW, offlineAsOf: null }}
          clientFirst="Sam"
          onRetry={() => {}}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("1 of 20 seats")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Worked" })).toBeTruthy();
    switchTo("de");
    expect(screen.getByText("1 von 20 Plätzen")).toBeTruthy();
    expect(screen.getByText("Keine passenden Kunden.")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Trainiert" })).toBeTruthy();
    expect(screen.getAllByText("Quadrizeps").length).toBeGreaterThan(0);
  });

  it.each([
    ["en", "Next", "Pick a programme."],
    ["de", "Weiter", "Wähle ein Programm."],
  ] as const)("asks for a programme in %s", async (language, next, message) => {
    switchTo(language);
    function Assign() {
      const assign = useAssignFromClient(ROSTER.data[0]!);
      return (
        <>
          <button type="button" onClick={assign.start}>
            start
          </button>
          {assign.element}
        </>
      );
    }
    renderCoach(<Assign />, {
      route: "/coach",
      path: "/coach",
      api: fakeApi(),
      library: fakeLibraryApi({ programmes: vi.fn().mockResolvedValue([]) }),
    });
    fireEvent.click(screen.getByRole("button", { name: "start" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: next }));
    expect(await within(dialog).findByText(message)).toBeTruthy();
  });
});
