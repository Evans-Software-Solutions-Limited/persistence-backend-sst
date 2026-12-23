import { act, cleanup, render, screen } from "@testing-library/react";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  changeText,
  dayLabel,
  dayMonth,
  monthOf,
  volume,
} from "../clients/sections/lib";
import {
  noteResolver,
  noteServerFields,
  measurementServerFields,
} from "../clients/tabs/forms";
import { NotesTabView } from "../clients/tabs/NotesTab";
import { habitPlan, measureTable } from "../clients/tabs/lib";
import { cadenceLabel, dateLabel } from "../photos/lib";
import type { ClientPhotoSet } from "../photos/types";

/** PER-246: the client sections, tabs and photos in German. */

beforeAll(() => loadLanguage("de"));
afterEach(() => {
  cleanup();
  setCurrentLanguage("en");
});
const switchTo = (language: "en" | "de") =>
  act(() => setCurrentLanguage(language));

const set = (takenOn: string): ClientPhotoSet => ({
  id: takenOn,
  takenOn,
  source: "app",
  status: "ready",
  createdAt: takenOn,
  updatedAt: takenOn,
  photos: [],
  weight: null,
  bodyFat: null,
});

describe("client sections in German", () => {
  it("writes dates and numbers the German way", () => {
    expect(dayMonth("2026-10-24")).toBe("24 Oct");
    switchTo("de");
    expect(dayMonth("2026-10-24")).toBe("24. Okt.");
    expect(dateLabel("2026-11-01")).toBe("1. Nov.");
    expect(monthOf("2027-01-31")).toBe("Jan");
    expect(dayLabel("2026-10-24")).toBe("Sa 24.");
    expect(volume(18_600)).toBe("18,6 t");
    expect(volume(850)).toBe("850 kg");
  });

  it("labels and counts in German", () => {
    switchTo("de");
    expect(cadenceLabel([set("2026-10-26")])).toBe("1 Aufnahme");
    expect(cadenceLabel([set("2026-10-26"), set("2026-10-12")])).toBe(
      "2 Aufnahmen · alle 2 Wochen",
    );
    expect(
      changeText({
        at: "2026-10-26",
        kind: "programme_added",
        name: null,
        fromName: null,
      }),
    ).toBe("Ein Programm hinzugefügt");
    expect(
      habitPlan({
        goalId: "g",
        category: "steps",
        label: "Steps",
        targetValue: 8000,
        unit: "steps",
        daysDone: 0,
        days: [],
      }),
    ).toBe("8.000 pro Tag");
    const rows = measureTable([
      {
        id: "m",
        measuredAt: "2026-10-26T08:00:00Z",
        weightKg: 82.4,
        bodyFatPercentage: null,
        chestCm: null,
        waistCm: null,
        hipsCm: null,
        leftArmCm: null,
        rightArmCm: null,
        leftThighCm: null,
        rightThighCm: null,
      },
    ]).rows;
    expect(rows[0]!.label).toBe("Gewicht");
  });

  it("changes an open Notes tab with the language", () => {
    render(
      <NotesTabView
        clientFirst="Sam"
        state={{ kind: "ready", data: { entries: [], asOf: "2026-10-26" } }}
        onSave={vi.fn()}
      />,
    );
    expect(screen.getByText("No notes on Sam yet.")).toBeTruthy();
    switchTo("de");
    expect(screen.getByText("Noch keine Notizen zu Sam.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Briefings/ })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Notiz speichern" }),
    ).toBeTruthy();
  });

  it("checks a note in the language in use then", async () => {
    const message = async () =>
      (
        await noteResolver({ mode: "private", text: "" }, undefined, {
          fields: {},
          shouldUseNativeValidation: false,
        })
      ).errors.text?.message;
    expect(await message()).toBe("Write something first.");
    switchTo("de");
    expect(await message()).toBe("Schreib zuerst etwas.");
    expect(noteServerFields().content).toMatchObject({
      message: "Prüfe die Notiz.",
    });
    expect(measurementServerFields().leftArmCm).toMatchObject({
      message: "Prüfe den linken Arm.",
    });
  });
});
