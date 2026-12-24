import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import {
  currentLanguage,
  loadLanguage,
  setCurrentLanguage,
} from "@persistence/i18n";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { refreshNamesOnLanguageChange } from "../lib/nameLanguage";
import { WorkoutBuilderContainer } from "../library/WorkoutBuilderContainer";
import { WorkoutsLibraryContainer } from "../library/WorkoutsLibraryContainer";
import { fakeApi, renderCoach } from "./helpers";
import {
  EXERCISES,
  exercise,
  fakeLibraryApi,
  workout,
  type FakeLibraryApi,
} from "./libraryFixtures";

/** PER-246: exercise names follow the language on open coach pages. */

vi.setConfig({ testTimeout: 20_000 });

const GERMAN: Record<string, string> = {
  "Bench press": "Bankdrücken",
  "Barbell row": "Langhantelrudern",
  "Incline DB press": "Schrägbankdrücken",
  Dips: "Barrenstütz",
};
const named = (name: string) =>
  currentLanguage() === "de" ? (GERMAN[name] ?? name) : name;

const saved = () => {
  const w = workout();
  return {
    ...w,
    exercises: w.exercises.map((ex) => ({
      ...ex,
      exercise: { ...ex.exercise!, name: named(ex.exercise!.name) },
    })),
  };
};

/** Answers in the language on screen when asked, as the server does. */
const library = (over: Partial<FakeLibraryApi> = {}) =>
  fakeLibraryApi({
    workouts: vi.fn(async () => [saved()]),
    workout: vi.fn(async () => saved()),
    updateWorkout: vi.fn(async () => saved()),
    createWorkout: vi.fn(async () => saved()),
    exercises: vi.fn(async () =>
      EXERCISES.map((e) => ({ ...e, name: named(e.name) })),
    ),
    exercise: vi.fn(async (id: string) => ({
      id,
      name: named(EXERCISES.find((e) => e.id === id)!.name),
    })),
    ...over,
  });

let client: QueryClient;
let stop: () => void;
beforeAll(() => loadLanguage("de"));
beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  stop = refreshNamesOnLanguageChange(client);
});
afterEach(() => {
  stop();
  cleanup();
  setCurrentLanguage("en");
});

const openBuilder = (lib: FakeLibraryApi, id?: string) =>
  renderCoach(<WorkoutBuilderContainer />, {
    route: `/coach/library/workouts/${id ? `${id}/edit` : "new"}`,
    path: `/coach/library/workouts/${id ? ":workoutId/edit" : "new"}`,
    api: fakeApi(),
    library: lib,
    queryClient: client,
  });
const speak = (language: "en" | "de") =>
  act(async () => setCurrentLanguage(language));

async function addIncline() {
  fireEvent.click(screen.getByRole("button", { name: /Add exercise/ }));
  const dlg = await screen.findByRole("dialog");
  fireEvent.click(
    await within(dlg).findByRole("checkbox", { name: /Incline DB press/ }),
  );
  fireEvent.click(within(dlg).getByRole("button", { name: /^Add/ }));
}

describe("a page left open while the language changes", () => {
  it("reads the workouts again and keeps the old names until they're here", async () => {
    let answer!: () => void;
    const lib = library();
    renderCoach(<WorkoutsLibraryContainer />, {
      route: "/coach/library/workouts",
      path: "/coach/library/workouts",
      api: fakeApi(),
      library: lib,
      queryClient: client,
    });
    expect((await screen.findAllByText(/Bench press/)).length).toBeTruthy();
    lib.workouts.mockReturnValue(
      new Promise((r) => {
        answer = () => {
          r([saved()]);
        };
      }),
    );
    await speak("de");
    await waitFor(() => expect(lib.workouts).toHaveBeenCalledTimes(2));
    expect(screen.getAllByText(/Bench press/).length).toBeTruthy();
    await act(async () => {
      answer();
    });
    expect((await screen.findAllByText(/Bankdrücken/)).length).toBeTruthy();
    expect(screen.queryByText(/Bench press/)).toBeNull();
  });

  it("drops an answer still on its way in the old language", async () => {
    const answers: ((names: string) => void)[] = [];
    const queryFn = vi.fn(() => new Promise<string>((r) => answers.push(r)));
    const key = ["coach", "notifications", "feed"];
    const read = client.fetchQuery({ queryKey: key, queryFn }).catch(() => {});
    await speak("de");
    await read;
    const again = client.fetchQuery({ queryKey: key, queryFn });
    answers[1]!("Bankdrücken");
    await again;
    answers[0]!("Bench press");
    await act(async () => {});
    expect(client.getQueryData(key)).toBe("Bankdrücken");
  });

  it("leaves reads without exercise names alone, and stops when told", async () => {
    client.setQueryData(["coach", "roster"], []);
    client.setQueryData(["coach", "you", "week"], {});
    await speak("de");
    const stale = (key: string[]) => client.getQueryState(key)!.isInvalidated;
    await waitFor(() => expect(stale(["coach", "you", "week"])).toBe(true));
    expect(stale(["coach", "roster"])).toBe(false);
    stop();
    client.setQueryData(["coach", "you", "week"], {});
    await speak("en");
    expect(stale(["coach", "you", "week"])).toBe(false);
  });
});

describe("the workout builder", () => {
  it("renames saved and just-added exercises, keeps edits, and saves the same", async () => {
    const lib = library();
    openBuilder(lib, "w-upper-a");
    const name = await screen.findByDisplayValue("Upper A");
    fireEvent.change(name, { target: { value: "Upper B" } });
    await addIncline();
    expect(lib.exercise).not.toHaveBeenCalled();

    await speak("de");
    expect((await screen.findAllByText("Schrägbankdrücken")).length).toBe(1);
    expect(screen.getAllByText("Bankdrücken").length).toBeTruthy();
    expect(screen.getByDisplayValue("Upper B")).toBeTruthy();
    // Only the added one is read by itself.
    expect(lib.exercise.mock.calls).toEqual([["ex-incline"]]);

    fireEvent.click(screen.getByRole("button", { name: /speichern/i }));
    await waitFor(() => expect(lib.updateWorkout).toHaveBeenCalled());
    const input = lib.updateWorkout.mock.calls[0]![1];
    expect(
      input.exercises.map((e: { exerciseId: string }) => e.exerciseId),
    ).toEqual(["ex-Bench press", "ex-Barbell row", "ex-incline"]);
    expect(input.name).toBe("Upper B");
    expect(JSON.stringify(input)).not.toMatch(/drücken|rudern/);
  });

  it("goes back to English names when the language does", async () => {
    openBuilder(library());
    await screen.findByRole("button", { name: /Add exercise/ });
    await addIncline();
    await speak("de");
    await screen.findByText("Schrägbankdrücken");
    await speak("en");
    expect(await screen.findByText("Incline DB press")).toBeTruthy();
  });

  it("keeps the name it has when an added exercise can't be read", async () => {
    const lib = library({ exercise: vi.fn().mockRejectedValue(new Error()) });
    openBuilder(lib);
    await screen.findByRole("button", { name: /Add exercise/ });
    await addIncline();
    await speak("de");
    await waitFor(() => expect(lib.exercise).toHaveBeenCalled());
    expect(screen.getByText("Incline DB press")).toBeTruthy();
  });

  it("shows every exercise the search returns, whichever name matched", async () => {
    setCurrentLanguage("de");
    const lib = library();
    openBuilder(lib);
    fireEvent.click(
      await screen.findByRole("button", { name: /Übung hinzufügen/ }),
    );
    const dlg = await screen.findByRole("dialog");
    fireEvent.change(within(dlg).getByRole("searchbox"), {
      target: { value: "bench" },
    });
    await waitFor(() =>
      expect(lib.exercises).toHaveBeenCalledWith("bench", []),
    );
    expect(await within(dlg).findByText("Bankdrücken")).toBeTruthy();
  });

  it("duplicates by id, with no German exercise name in the copy", async () => {
    setCurrentLanguage("de");
    const lib = library({
      workouts: vi.fn(async () => [
        {
          ...saved(),
          exercises: [exercise({ name: "Bankdrücken", exerciseId: "ex-1" })],
        },
      ]),
    });
    renderCoach(<WorkoutsLibraryContainer />, {
      route: "/coach/library/workouts",
      path: "/coach/library/workouts",
      api: fakeApi(),
      library: lib,
      queryClient: client,
    });
    fireEvent.click(await screen.findByRole("button", { name: /Duplizieren/ }));
    await waitFor(() => expect(lib.createWorkout).toHaveBeenCalled());
    const input = lib.createWorkout.mock.calls[0]![0];
    expect(input.name).toBe("Copy of Upper A");
    expect(input.exercises[0].exerciseId).toBe("ex-1");
    expect(JSON.stringify(input)).not.toContain("Bankdrücken");
  });
});
