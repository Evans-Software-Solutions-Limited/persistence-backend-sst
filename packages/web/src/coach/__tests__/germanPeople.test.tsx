import { act, cleanup, render, screen } from "@testing-library/react";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { checkoutRefusalMessage } from "../api/coachCheckout";
import { ClientWeekPanel } from "../chat/ClientWeekPanel";
import { composerResolver } from "../chat/chatForm";
import { listTime, previewOf } from "../chat/chatModel";
import { priceLabel } from "../join/joinLib";
import { coachingDetails } from "../lib/settings";
import { SetupChecklistView } from "../you/SetupChecklistView";
import { recordsLine, subscriptionLine, weekCells } from "../you/lib";

/** PER-246: chat, sign-up, You and client settings in German. */

beforeAll(() => loadLanguage("de"));
afterEach(() => {
  cleanup();
  setCurrentLanguage("en");
});

describe("people screens in German", () => {
  it("changes an open checklist, with its plural", () => {
    render(
      <MemoryRouter>
        <SetupChecklistView
          state={{
            state: "ok",
            steps: [{ key: "profile", done: false }],
            done: 0,
          }}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("0 of 1 steps done.")).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    expect(screen.getByText("0 von 1 Schritt erledigt.")).toBeTruthy();
    expect(screen.getByText("Namen hinzufügen")).toBeTruthy();
    expect(screen.getByText("Profil bearbeiten")).toBeTruthy();
  });

  it("names the week panel beside an open chat", () => {
    render(<ClientWeekPanel clientId="c1" name="Priya Nair" rows={[]} />);
    expect(
      screen.getByRole("region", { name: "Priya this week" }),
    ).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    expect(
      screen.getByRole("region", { name: "Priya diese Woche" }),
    ).toBeTruthy();
  });

  it("writes dates, numbers and prices the German way", () => {
    setCurrentLanguage("de");
    const now = new Date(2026, 10, 29, 12);
    expect(listTime(new Date(2026, 9, 28).toISOString(), now)).toBe("28. Okt.");
    expect(
      coachingDetails({ since: "2026-08-04T09:00:00.000Z", seatLimit: 20 }),
    ).toEqual([
      { label: "Kunde seit", value: "4. Aug. 2026" },
      { label: "Platz", value: "1 von 20" },
    ]);
    const week = weekCells({
      totals: { workouts: 1, durationSeconds: 0, volumeKg: 12_500, sets: 0 },
      records: [],
    });
    expect(week[1]).toMatchObject({ label: "Volumen", value: "12,5" });
    expect(priceLabel({ monthly: 34.99, annual: 289.99 }, "monthly")).toBe(
      "34,99\u00a0£ / Monat",
    );
    // German nouns keep their capital.
    expect(recordsLine(["Kniebeuge", "Bankdrücken"])).toBe(
      "Kniebeuge, Bankdrücken",
    );
    expect(previewOf(null, "me")).toBe("Noch keine Nachrichten");
    expect(
      subscriptionLine({ seats: { used: 1, limit: 1, plan: null } } as never),
    ).toBe("1 von 1 Kunde");
  });

  it("checks the composer and answers a refusal in the language in use", async () => {
    const message = async () =>
      (
        await composerResolver(
          { text: " ", link: null, photo: null },
          undefined,
          { fields: {}, shouldUseNativeValidation: false },
        )
      ).errors.text?.message;
    expect(await message()).toBe("Write a message, or add a photo or link.");
    act(() => setCurrentLanguage("de"));
    expect(await message()).toBe(
      "Schreib eine Nachricht oder füge ein Foto oder einen Link hinzu.",
    );
    expect(checkoutRefusalMessage(new Error("x"))).toBe(
      "Wir konnten die Zahlung nicht starten. Versuche es gleich noch einmal.",
    );
  });
});
