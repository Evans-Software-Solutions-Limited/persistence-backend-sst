import {
  ME,
  PICK_PROGRAMME,
  PICK_WHO,
  assignButtonLabel,
  assignClientLine,
  assignFilterCounts,
  assignProgramAccepts,
  assignProgramResolver,
  assignSummary,
  filterAssignClients,
  scopeAssignTargets,
  startsInOrderLine,
} from "@/ui/forms/assignProgramForms";
import { makeTrainerClients } from "@/ui/presenters/coach/__tests__/trainerClients.fixture";

const resolve = (values: Parameters<typeof assignProgramAccepts>[0]) =>
  assignProgramResolver(values, undefined, {
    fields: {},
    shouldUseNativeValidation: false,
  });

const NAMES: Record<string, string> = {
  "c-tom": "Tom",
  "c-sam": "Sam",
  "c-priya": "Priya",
  "c-ali": "Ali",
};
const nameOf = (id: string) => NAMES[id] ?? "?";

describe("assignProgramForms (PER-140, PER-196)", () => {
  it("needs at least one person and a programme; there is no date field", async () => {
    const empty = {
      targets: [],
      programId: "",
      showInPlan: true,
      showInLibrary: true,
    };
    expect(assignProgramAccepts(empty)).toBe(false);
    const result = await resolve(empty);
    expect(result.errors.targets?.message).toBe(PICK_WHO);
    expect(result.errors.programId?.message).toBe(PICK_PROGRAMME);

    const ok = { ...empty, targets: [ME, "c-tom"], programId: "p-1" };
    expect(assignProgramAccepts(ok)).toBe(true);
    expect((await resolve(ok)).values).toEqual(ok);
    expect(Object.keys(ok)).not.toContain("startDate");
  });

  it("says it runs in order with Next, never a start date", () => {
    expect(startsInOrderLine(ME)).toBe(
      "You start at workout 1 and do them in order. Next moves on each time you finish one. No start date.",
    );
    expect(startsInOrderLine("Sam")).toBe(
      "Sam starts at workout 1 and does them in order. Next moves on each time they finish one. No start date.",
    );
    expect(startsInOrderLine(null)).toMatch(/^They start at workout 1/);
  });

  it("names who the button assigns to, as C2d does", () => {
    expect(assignButtonLabel([], nameOf)).toBe("Assign programme");
    expect(assignButtonLabel([ME], nameOf)).toBe("Assign to you");
    expect(assignButtonLabel(["c-tom"], nameOf)).toBe("Assign to Tom");
    expect(assignButtonLabel([ME, "c-tom"], nameOf)).toBe(
      "Assign to you and Tom",
    );
    // Me is named first even when ticked after a client.
    expect(assignButtonLabel(["c-tom", ME, "c-sam"], nameOf)).toBe(
      "Assign to you, Tom and Sam",
    );
    expect(assignButtonLabel(["c-tom", "c-sam", "c-priya"], nameOf)).toBe(
      "Assign to Tom, Sam and Priya",
    );
    expect(assignButtonLabel([ME, "c-tom", "c-sam", "c-priya"], nameOf)).toBe(
      "Assign to you and 3 clients",
    );
    expect(
      assignButtonLabel(["c-tom", "c-sam", "c-priya", "c-ali"], nameOf),
    ).toBe("Assign to 4 clients");
  });

  it("searches by name and filters to clients with no programme", () => {
    const clients = makeTrainerClients().filter((c) => c.status === "active");
    clients[0] = { ...clients[0]!, programLabel: "Strength · Wk 2 / 8" };
    const counts = assignFilterCounts(clients);
    expect(counts.all).toBe(clients.length);
    expect(counts.noProgramme).toBe(clients.length - 1);

    expect(filterAssignClients(clients, "", "all")).toHaveLength(
      clients.length,
    );
    expect(
      filterAssignClients(clients, "", "noProgramme").map((c) => c.id),
    ).not.toContain(clients[0]!.id);
    // Case-insensitive, ignores surrounding spaces.
    expect(
      filterAssignClients(clients, "  hayWARD ", "all").map((c) => c.id),
    ).toEqual(["c-tom"]);
    expect(filterAssignClients(clients, "zzz", "all")).toEqual([]);
    // Search and chip combine.
    expect(filterAssignClients(clients, "hayward", "noProgramme")).toEqual([]);
  });

  it("gives each client a line: their programme, or none", () => {
    const [c] = makeTrainerClients();
    expect(assignClientLine({ ...c!, programLabel: null })).toBe(
      "No programme",
    );
    expect(assignClientLine({ ...c!, programLabel: "Lean bulk · Wk 6" })).toBe(
      "On Lean bulk · Wk 6",
    );
  });

  it("only sends to Me and active clients; anyone else is kept back", () => {
    const active = new Set(["c-tom", "c-sam"]);
    expect(
      scopeAssignTargets([ME, "c-tom", "c-gone", "c-sam"], (id) =>
        active.has(id),
      ),
    ).toEqual({ send: [ME, "c-tom", "c-sam"], refused: ["c-gone"] });
  });

  it("sums up a partial run so nothing is hidden", () => {
    expect(assignSummary([], nameOf)).toBe("");
    expect(
      assignSummary(
        [
          { target: ME, kind: "assigned" },
          { target: "c-tom", kind: "assigned" },
          { target: "c-sam", kind: "queued" },
          { target: "c-priya", kind: "failed" },
        ],
        nameOf,
      ),
    ).toBe(
      "Assigned to you and Tom. Waiting to send to Sam: it assigns when you're back online. Couldn't assign to Priya.",
    );
    expect(
      assignSummary(
        [
          { target: "c-tom", kind: "failed" },
          { target: "c-sam", kind: "failed" },
        ],
        nameOf,
      ),
    ).toBe("Couldn't assign to Tom and Sam.");
  });
});
