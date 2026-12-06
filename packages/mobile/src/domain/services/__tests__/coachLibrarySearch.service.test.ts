import type { CoachForm } from "@/domain/models/coachForms";
import type { CoachResource } from "@/domain/models/coachResources";
import type { ProgramSummary } from "@/domain/models/program";
import type { Workout } from "@/domain/models/workout";
import {
  formLine,
  normaliseLibraryQuery,
  programmeLine,
  searchLibrary,
  type LibrarySearchSources,
} from "@/domain/services/coachLibrarySearch.service";

const programme = (
  id: string,
  name: string,
  over: Partial<ProgramSummary> = {},
): ProgramSummary => ({
  id,
  name,
  description: null,
  durationWeeks: 12,
  daysPerWeek: 4,
  workoutCount: 8,
  activeClientCount: 5,
  createdAt: null,
  updatedAt: null,
  ...over,
});

const workout = (id: string, name: string) =>
  ({
    id,
    name,
    description: null,
    createdBy: "coach",
    visibility: "private",
    estimatedDurationMinutes: 45,
    showInOwnerLibrary: true,
    exercises: [],
    createdAt: "2026-10-20T00:00:00Z",
    updatedAt: "2026-10-20T00:00:00Z",
  }) as Workout;

const form = (
  id: string,
  title: string,
  over: Partial<CoachForm> = {},
): CoachForm => ({
  id,
  title,
  description: null,
  templateKey: null,
  available: true,
  revision: 1,
  archivedAt: null,
  createdAt: "2026-11-01T09:00:00Z",
  updatedAt: "2026-11-01T09:00:00Z",
  version: null,
  ...over,
});

const resource = (
  id: string,
  title: string,
  over: Partial<CoachResource> = {},
): CoachResource => ({
  id,
  kind: "file",
  title,
  url: null,
  mediaId: "m",
  mime: "application/pdf",
  bytes: 2048,
  revision: 1,
  archivedAt: null,
  createdAt: "2026-11-01T09:00:00Z",
  updatedAt: "2026-11-01T09:00:00Z",
  ...over,
});

const sources: LibrarySearchSources = {
  programmes: [
    programme("p1", "Lean bulk · Upper / Lower"),
    programme("p2", "Return to running", {
      description: "Gentle build back after a calf strain",
    }),
  ],
  workouts: [workout("w1", "Upper A"), workout("w2", "Lower B")],
  forms: [
    form("f1", "Weekly check-in"),
    form("f2", "Old upper-body survey", {
      archivedAt: "2026-11-02T00:00:00Z",
    }),
  ],
  resources: [
    resource("r1", "Upper body warm-up"),
    resource("r2", "Studio booking", {
      kind: "link",
      url: "https://www.studio-upper.example/book",
      mediaId: null,
      mime: null,
      bytes: null,
    }),
    resource("r3", "Upper archived", { archivedAt: "2026-11-02T00:00:00Z" }),
  ],
};

const ids = (rows: readonly { id: string }[]) => rows.map((r) => r.id);

describe("normaliseLibraryQuery", () => {
  it("trims and lower-cases", () => {
    expect(normaliseLibraryQuery("  UpPer ")).toBe("upper");
    expect(normaliseLibraryQuery("   ")).toBe("");
  });
});

describe("searchLibrary (PER-198)", () => {
  it("matches programmes by name, ignoring case", () => {
    const r = searchLibrary(sources, "LEAN");
    expect(ids(r.programmes)).toEqual(["p1"]);
    expect(r.total).toBe(1);
  });

  it("matches programmes by description too", () => {
    expect(ids(searchLibrary(sources, "calf").programmes)).toEqual(["p2"]);
  });

  it("matches workouts by name", () => {
    const r = searchLibrary(sources, "lower b");
    expect(ids(r.workouts)).toEqual(["w2"]);
    // "Lower" is also in a programme name, but "lower b" is not.
    expect(r.programmes).toEqual([]);
    expect(r.total).toBe(1);
  });

  it("matches forms by title, leaving archived forms out", () => {
    expect(ids(searchLibrary(sources, "check-in").forms)).toEqual(["f1"]);
    expect(searchLibrary(sources, "survey").forms).toEqual([]);
  });

  it("matches resources by title or a link's site, leaving archived ones out", () => {
    expect(ids(searchLibrary(sources, "warm-up").resources)).toEqual(["r1"]);
    expect(ids(searchLibrary(sources, "studio-upper").resources)).toEqual([
      "r2",
    ]);
  });

  it("finds matches across every type at once, in each type's order", () => {
    const r = searchLibrary(sources, " upper ");
    expect(ids(r.programmes)).toEqual(["p1"]);
    expect(ids(r.workouts)).toEqual(["w1"]);
    expect(r.forms).toEqual([]); // only the archived form says "upper"
    expect(ids(r.resources)).toEqual(["r1", "r2"]);
    expect(r.total).toBe(4);
  });

  it("finds nothing when nothing matches", () => {
    expect(searchLibrary(sources, "zzz")).toEqual({
      programmes: [],
      workouts: [],
      forms: [],
      resources: [],
      total: 0,
    });
  });

  it("finds nothing for a blank query", () => {
    expect(searchLibrary(sources, "   ").total).toBe(0);
  });

  it("treats a source with nothing cached as empty", () => {
    const r = searchLibrary(
      { programmes: null, workouts: null, forms: null, resources: null },
      "upper",
    );
    expect(r.total).toBe(0);
  });
});

describe("programmeLine (C5c)", () => {
  it("reads weeks, days and who uses it", () => {
    expect(programmeLine(programme("p", "x"))).toBe("12 wk · 4 d · 5 using it");
  });

  it("says Draft when nobody uses it, and Ongoing with no length", () => {
    expect(
      programmeLine(
        programme("p", "x", {
          durationWeeks: null,
          daysPerWeek: 3,
          activeClientCount: 0,
        }),
      ),
    ).toBe("Ongoing · 3 d · Draft");
  });
});

describe("formLine", () => {
  it("counts questions", () => {
    expect(formLine({ version: null })).toBe("0 questions");
    expect(
      formLine({
        version: {
          id: "v",
          version: 1,
          createdAt: "x",
          questions: [
            { id: "q", type: "short_text", prompt: "q", required: true },
          ],
        },
      }),
    ).toBe("1 question");
  });
});
