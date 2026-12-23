import { setCurrentLanguage } from "@persistence/i18n";

import { runningBlock } from "@/ui/containers/quickActions/QuickActionsPanel";
import { savedWorkoutsLine } from "@/ui/containers/quickActions/useAthleteQuickActions";
import { pButtonLabel } from "@/ui/presenters/quickActions/PButton";

describe("quick actions in German", () => {
  afterEach(() => setCurrentLanguage("en"));

  const running = (total: number, name: string) =>
    runningBlock(
      {
        client: null,
        name,
        elapsed: "04:10",
        exercisesDone: 0,
        exercisesTotal: total,
        sessionId: "s",
      } as unknown as Parameters<typeof runningBlock>[0],
      jest.fn(),
    );

  it("counts workouts and exercises at 1 and 2", () => {
    setCurrentLanguage("de");
    expect(savedWorkoutsLine(1)).toBe("1 gespeichertes Workout");
    expect(savedWorkoutsLine(2)).toBe("Deine 2 Workouts");
    expect(running(1, "Push").detail).toBe("0 von 1 Übung");
    expect(running(2, "Push").detail).toBe("0 von 2 Übungen");
    expect(pButtonLabel("athlete", false, "04:10")).toBe(
      "Workout läuft, 04:10. Schnell eintragen",
    );
  });

  it("translates only the default session name", () => {
    expect(running(1, "Quick Workout").title).toBe("Quick Workout");
    setCurrentLanguage("de");
    expect(running(1, "Quick Workout").title).toBe("Schnelles Workout");
    expect(running(1, "Push").title).toBe("Push");
  });
});
