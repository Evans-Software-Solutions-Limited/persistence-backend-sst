import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { BodyTabView, type BodyHero } from "../clients/tabs/BodyTab";
import { HabitsTabView } from "../clients/tabs/HabitsTab";
import { NotesTabView } from "../clients/tabs/NotesTab";
import type { HabitsMonth } from "../clients/tabs/types";
import { apiError } from "./helpers";

/**
 * PER-218: the Body, Habits and Notes presenters on their own, for the
 * states the page tests don't reach: behind pace, no target, one weigh-in,
 * a bare history row and each failure's words.
 */

afterEach(cleanup);

const HERO: BodyHero = {
  weightKg: 82.4,
  weekChangeKg: -0.2,
  pace: "behind",
  points: [{ date: "2026-10-26", kg: 82.4 }],
  targetKg: null,
  targetDate: null,
  weeks: 1,
};

function body(over: Partial<Parameters<typeof BodyTabView>[0]> = {}) {
  const props: Parameters<typeof BodyTabView>[0] = {
    clientFirst: "Sam",
    coachFirst: null,
    hero: { kind: "ready", data: HERO },
    table: {
      kind: "ready",
      data: {
        rows: [],
        latestAt: null,
        history: [
          {
            id: "h1",
            measuredAt: null,
            weightKg: null,
            bodyFatPercentage: "",
            chestCm: null,
            waistCm: null,
            hipsCm: null,
            leftArmCm: null,
            rightArmCm: null,
            leftThighCm: null,
            rightThighCm: null,
          },
        ],
      },
    },
    dialog: null,
    onOpen: vi.fn(),
    onClose: vi.fn(),
    onSave: vi.fn(),
    ...over,
  };
  return render(
    <MemoryRouter>
      <div className="persistence-coach">
        <BodyTabView {...props} />
      </div>
    </MemoryRouter>,
  );
}

describe("BodyTabView", () => {
  it("behind pace, no target, one weigh-in and a bare history row", () => {
    const { container } = body();
    expect(screen.getByText("−0.2 this week · behind pace").className).toBe(
      "pl warn",
    );
    // One weigh-in: no line to draw.
    expect(container.querySelector(".body-chart")).toBeNull();
    const strip = container.querySelector(".body-strip") as HTMLElement;
    expect(strip.textContent).toBe(
      "82.4Start · 26 Oct82.4Now—Target1wkLogged weekly",
    );
    expect(screen.getByRole("heading", { name: "Measurements" })).toBeTruthy();
    // No coach name yet: "by you".
    expect(
      screen.getByText(
        "Logged by you shows as “by you” in Sam’s history (audited).",
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "History" }));
    const item = within(
      screen.getByRole("list", { name: "Measurement history" }),
    ).getByRole("listitem");
    expect(item.textContent).toBe("——");
  });

  it("a change with no goal says only 'this week'; no weigh-ins at all shows dashes", () => {
    body({
      hero: {
        kind: "ready",
        data: {
          ...HERO,
          weekChangeKg: 0.3,
          pace: null,
          points: [],
        },
      },
    });
    expect(screen.getByText("+0.3 this week").className).toBe("pl ok");
    expect(screen.getByText("Start").previousSibling?.textContent).toBe("—");
  });

  it("no week change: no pill; loading states say so", () => {
    const { container } = body({
      hero: { kind: "ready", data: { ...HERO, weekChangeKg: null } },
      table: { kind: "loading" },
    });
    expect(container.querySelector(".body-hero .pl")).toBeNull();
    expect(screen.getByText("Loading…")).toBeTruthy();
    cleanup();
    body({ hero: { kind: "loading" } });
    expect(screen.getByText("Loading…")).toBeTruthy();
  });

  it("the dialog words a failure from the API, or any other", async () => {
    const onSave = vi
      .fn()
      .mockRejectedValueOnce(apiError(409, { message: "Try that again." }))
      .mockRejectedValueOnce(new Error("network"));
    body({ dialog: "weight", onSave });
    const dialog = screen.getByRole("dialog", { name: "Log weight for Sam" });
    fireEvent.change(within(dialog).getByLabelText("Weight (kg)"), {
      target: { value: "80" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("Try that again.")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(
      await within(dialog).findByText("We couldn't save that. Try again."),
    ).toBeTruthy();
  });
});

const HABITS: HabitsMonth["habits"] = [
  {
    goalId: "g-gym",
    category: "gym",
    label: "Gym",
    targetValue: 1,
    unit: "x",
    daysDone: 1,
    days: [true, false, false, false, false, false, false],
  },
];

function habits(over: Partial<Parameters<typeof HabitsTabView>[0]> = {}) {
  return render(
    <MemoryRouter>
      <HabitsTabView
        clientFirst="Sam"
        state={{
          kind: "ready",
          data: { from: "a", to: "b", habits: HABITS, asOf: "x" },
        }}
        settingsHref="/s"
        adding={false}
        onAdd={vi.fn()}
        onCancelAdd={vi.fn()}
        onSaveHabit={vi.fn()}
        {...over}
      />
    </MemoryRouter>,
  );
}

describe("HabitsTabView", () => {
  it("a habit with no target shows its name alone; none set by this coach", () => {
    habits();
    expect(
      screen.getByRole("img", { name: "Gym: done 1 of the last 7 days" }),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Set by you" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Set by Sam" })).toBeTruthy();
  });

  it("every habit set: no + Add habit", () => {
    const all = ["steps", "water", "sleep", "gym"].map((category) => ({
      ...HABITS[0]!,
      goalId: category,
      category,
    }));
    habits({
      state: {
        kind: "ready",
        data: { from: "a", to: "b", habits: all, asOf: "x" },
      },
    });
    expect(screen.queryByRole("button", { name: "+ Add habit" })).toBeNull();
  });

  it("Add habit survives a refetch taking away the picked habit", async () => {
    const view = (list: HabitsMonth["habits"]) => (
      <MemoryRouter>
        <HabitsTabView
          clientFirst="Sam"
          state={{
            kind: "ready",
            data: { from: "a", to: "b", habits: list, asOf: "x" },
          }}
          settingsHref="/s"
          adding
          onAdd={vi.fn()}
          onCancelAdd={vi.fn()}
          onSaveHabit={vi.fn()}
        />
      </MemoryRouter>
    );
    const { rerender } = render(view(HABITS));
    const select = screen.getByLabelText("Habit") as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "water" } });
    expect(screen.getByLabelText("Target (L a day)")).toBeTruthy();

    // Water was just set elsewhere: the form moves to the first habit left.
    const water = { ...HABITS[0]!, goalId: "w", category: "water" };
    rerender(view([...HABITS, water]));
    await waitFor(() =>
      expect((screen.getByLabelText("Habit") as HTMLSelectElement).value).toBe(
        "steps",
      ),
    );
    expect(
      (screen.getByLabelText("Target (steps a day)") as HTMLInputElement).value,
    ).toBe("8000");

    // Every habit set: the form goes, nothing breaks.
    const all = ["steps", "water", "sleep", "gym"].map((category) => ({
      ...HABITS[0]!,
      goalId: category,
      category,
    }));
    rerender(view(all));
    expect(screen.queryByRole("form", { name: "Add habit" })).toBeNull();
  });

  it("Add habit words offline and any other failure", async () => {
    const onSaveHabit = vi
      .fn()
      .mockRejectedValueOnce(apiError(0, null, true))
      .mockRejectedValueOnce(new Error("x"));
    habits({ adding: true, onSaveHabit });
    const form = screen.getByRole("form", { name: "Add habit" });
    fireEvent.click(within(form).getByRole("button", { name: "Add habit" }));
    expect(
      await within(form).findByText(
        "You're offline. Try again when you're back online.",
      ),
    ).toBeTruthy();
    fireEvent.click(within(form).getByRole("button", { name: "Add habit" }));
    expect(
      await within(form).findByText("We couldn't add that habit. Try again."),
    ).toBeTruthy();
    expect(onSaveHabit).toHaveBeenCalledWith({
      category: "steps",
      target: "8000",
    });
  });
});

describe("NotesTabView", () => {
  it("words an API failure and any other, for a note and a brief", async () => {
    const onSave = vi
      .fn()
      .mockRejectedValueOnce(apiError(409, { message: "Busy, try again." }))
      .mockRejectedValueOnce(new Error("x"))
      .mockRejectedValueOnce(new Error("x"));
    render(
      <NotesTabView
        clientFirst="Sam"
        state={{ kind: "ready", data: { entries: [], asOf: "x" } }}
        onSave={onSave}
      />,
    );
    const box = screen.getByLabelText("Private note");
    fireEvent.change(box, { target: { value: "hi" } });
    fireEvent.click(screen.getByRole("button", { name: "Save note" }));
    expect(await screen.findByText("Busy, try again.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save note" }));
    expect(
      await screen.findByText("We couldn't save that note. Try again."),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Brief to Sam" }));
    fireEvent.change(screen.getByLabelText("Brief to Sam"), {
      target: { value: "go" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send brief" }));
    expect(
      await screen.findByText("We couldn't send that brief. Try again."),
    ).toBeTruthy();
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(3));
  });
});
