import {
  ME,
  PICK_PROGRAMME,
  PICK_WHO,
  assignProgramAccepts,
  assignProgramResolver,
  startsInOrderLine,
} from "@/ui/forms/assignProgramForms";

const resolve = (values: Parameters<typeof assignProgramAccepts>[0]) =>
  assignProgramResolver(values, undefined, {
    fields: {},
    shouldUseNativeValidation: false,
  });

describe("assignProgramForms (PER-140)", () => {
  it("needs who and which programme; there is no date field", async () => {
    const empty = {
      target: "",
      programId: "",
      showInPlan: true,
      showInLibrary: true,
    };
    expect(assignProgramAccepts(empty)).toBe(false);
    const result = await resolve(empty);
    expect(result.errors.target?.message).toBe(PICK_WHO);
    expect(result.errors.programId?.message).toBe(PICK_PROGRAMME);

    const ok = { ...empty, target: ME, programId: "p-1" };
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
});
