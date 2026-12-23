import { setCurrentLanguage } from "@persistence/i18n";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import {
  completeSessionCommand,
  logSetCommand,
  startSessionCommand,
} from "@/application/commands/session";
import { sessionDisplayName } from "@/domain/services/sessionService";
import {
  lastTimeHint,
  setCountLabel,
} from "@/domain/services/setTargets.service";
import { muscleShare } from "@/domain/services/workoutSummary";
import {
  RECORD_LABEL,
  listNames,
  minutes,
  recordText,
  shortDate,
  summaryShareText,
  volumeText,
} from "@/ui/presenters/summaryFormat";

const WHEN = new Date(2026, 11, 16, 17, 30).toISOString();

describe("session words", () => {
  afterEach(() => setCurrentLanguage("en"));

  it("saves and sends Quick Workout in English, shown in German", () => {
    setCurrentLanguage("de");
    const storage = new InMemoryStorageAdapter();
    let n = 0;
    const deps = { storage, userId: "u", generateId: () => `${++n}` };
    const started = startSessionCommand(deps, {});
    expect(started.ok && started.value.name).toBe("Quick Workout");
    expect(sessionDisplayName("Quick Workout")).toBe("Schnelles Workout");
    expect(sessionDisplayName("Quick Workout B")).toBe("Quick Workout B");
    const missing = logSetCommand(
      { ...deps, userId: "other" },
      { sessionExerciseId: "x" },
    );
    expect(!missing.ok && missing.error.message).toContain("Kein aktives");
    const done = completeSessionCommand(deps);
    expect(done.ok && done.value.session.name).toBe("Quick Workout");
  });

  it("keeps the English formats exactly", () => {
    expect(shortDate(WHEN)).toBe("16 Dec");
    expect(volumeText(4820, "kg")).toBe("4,820");
    expect(minutes(3120)).toBe("52 min");
    expect(setCountLabel(1)).toBe("1 set");
    expect(RECORD_LABEL.max_weight).toBe("Max weight");
    expect(listNames(["Brad", "Tom", "Inés"])).toBe("Brad, Tom and Inés");
    expect(lastTimeHint({ 1: { weightKg: 92.5, reps: 8 } }, "kg")).toBe(
      "Last time 92.5 kg × 8",
    );
  });

  it("writes dates, numbers and plurals in German", () => {
    setCurrentLanguage("de");
    expect(shortDate(WHEN)).toBe("16. Dez.");
    expect(volumeText(4820, "kg")).toBe("4.820");
    expect(recordText({ recordType: "max_weight" }, 62.5, "kg")).toBe(
      "62,5 kg",
    );
    expect(setCountLabel(1)).toBe("1 Satz");
    expect(setCountLabel(2)).toBe("2 Sätze");
    expect(listNames(["Brad", "Tom"])).toBe("Brad und Tom");
    expect(lastTimeHint({ 1: { weightKg: 92.5, reps: 8 } }, "kg")).toBe(
      "Zuletzt 92,5 kg × 8",
    );
  });

  it("follows the language after the model was built", () => {
    const muscles = muscleShare([
      { primary: ["quadriceps"], secondary: [], completedSets: 1 },
    ]);
    expect(muscles.accessibilityLabel).toBe("Muscles worked: quads 100%");
    const model = {
      name: "Quick Workout",
      startedAt: WHEN,
      durationSeconds: 60,
      volumeKg: 62.5,
      sets: 1,
      reps: 1,
      distanceMeters: 0,
      exercises: [],
      volume: [],
    };
    const share = () =>
      summaryShareText("totals", {
        model,
        muscles,
        records: [],
        rating: null,
        unit: "kg",
      });
    expect(share()).toContain("· 1 sets · 1 reps");
    setCurrentLanguage("de");
    expect(muscles.accessibilityLabel).toBe(
      "Trainierte Muskeln: Quadrizeps 100 %",
    );
    expect(share()).toContain("Schnelles Workout · 16. Dez. · 1 Min.");
    expect(share()).toContain("· 1 Satz · 1 Wdh.");
  });
});
