import { act, cleanup, render, screen } from "@testing-library/react";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { chipLabel, exerciseDetail } from "../library/exercises";
import { programmeResolver, emptyProgramme } from "../library/programmeForm";
import {
  cycleLine,
  editedLabel,
  lengthLabel,
  usageLine,
  whoIsOn,
} from "../library/programmes";
import {
  emptyWorkout,
  fromExercise,
  setsLine,
  shownName,
} from "../library/workoutBuilder";
import { WorkoutsLibrary } from "../library/WorkoutsLibrary";
import { workoutErrors } from "../library/workoutForm";
import { assignment, exercise } from "./libraryFixtures";

/** PER-246: the coach Library's programmes and workouts in German. */

beforeAll(() => loadLanguage("de"));
afterEach(() => {
  cleanup();
  setCurrentLanguage("en");
});
const german = () => setCurrentLanguage("de");

describe("the Library in German", () => {
  it("counts in the singular and the plural", () => {
    german();
    const sets = (targetSets: number) =>
      setsLine({
        reps: null,
        targetSets,
        targetRepsMin: 8,
        targetRepsMax: 8,
      });
    expect(sets(1)).toBe("1 Satz · 8 Wdh.");
    expect(sets(3)).toBe("3 Sätze · 8 Wdh.");
    expect(cycleLine({ durationWeeks: 12, daysPerWeek: 4 }, 4)).toBe(
      "Wiederholt sich im Zyklus · 12 Runden · insgesamt 48 Workouts",
    );
    const usage = {
      programmeId: "p",
      name: "Lean",
      position: 1,
      cycleLength: 4,
      clients: 1,
    };
    expect(usageLine(usage)).toBe("Workout 1 von 4 · 1 Kunde");
    expect(whoIsOn([assignment(), assignment(), assignment()])).toMatch(
      /und 2 weitere sind in diesem Programm\.$/,
    );
  });

  it("names lengths, dates and filters", () => {
    german();
    expect(lengthLabel({ durationWeeks: null, daysPerWeek: 3 })).toBe(
      "Laufend · 3× pro Woche",
    );
    expect(
      editedLabel("2026-10-20T12:00:00Z", new Date("2026-12-01T12:00:00Z")),
    ).toBe("Bearbeitet am 20. Okt.");
    expect(chipLabel("Shoulders")).toBe("Schultern");
    expect(
      exerciseDetail(
        {
          id: "e",
          name: "Push-up",
          category: null,
          primaryMuscles: ["m"],
          secondaryMuscles: null,
          equipmentRequired: null,
        },
        new Map([["m", "Chest"]]),
        new Map(),
      ),
    ).toBe("Chest · Körpergewicht");
  });

  it("renames an exercise the library no longer has", () => {
    const gone = fromExercise(exercise({ exercise: null }));
    expect(shownName(gone)).toBe("Exercise");
    german();
    expect(shownName(gone)).toBe("Übung");
  });

  it("says what is missing in the language in use then", async () => {
    const programmeName = async () =>
      (
        await programmeResolver(emptyProgramme(), undefined, {
          fields: {},
          shouldUseNativeValidation: false,
        })
      ).errors.name?.message;
    expect(await programmeName()).toBe("Give the programme a name.");
    expect(workoutErrors(emptyWorkout()).name).toBe("Workout name is required");
    german();
    expect(await programmeName()).toBe("Gib dem Programm einen Namen.");
    expect(workoutErrors(emptyWorkout()).name).toBe(
      "Gib dem Workout einen Namen",
    );
  });

  it("changes an open Workouts page", () => {
    const nothing = () => {};
    render(
      <MemoryRouter>
        <WorkoutsLibrary
          all={[]}
          shown={[]}
          query=""
          selected={null}
          programmeCounts={new Map()}
          selectedUses={[]}
          offlineAsOf={null}
          loadError={null}
          error={null}
          busy={false}
          onQuery={nothing}
          onClear={nothing}
          onRetry={nothing}
          onCreate={nothing}
          onSelect={nothing}
          onEdit={nothing}
          onDuplicate={nothing}
          onOpenProgramme={nothing}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("No workouts yet")).toBeTruthy();
    act(() => german());
    expect(screen.getByText("Noch keine Workouts")).toBeTruthy();
  });
});
