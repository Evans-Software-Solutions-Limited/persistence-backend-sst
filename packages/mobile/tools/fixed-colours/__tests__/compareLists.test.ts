import { type Lists, listProblems } from "../compareLists";

const problems = (over: Partial<Lists>) =>
  listProblems({
    now: {},
    before: null,
    found: {},
    sameInBoth: {},
    sameInBothBefore: null,
    wasThere: () => true,
    ...over,
  });

describe("listProblems", () => {
  it("is happy when the lists match the source and are no longer", () => {
    expect(
      problems({
        now: { "fuel.json": { a: 2 }, "coach.json": { b: 1 } },
        before: { "fuel.json": { a: 3, b: 1, c: 4 } },
        found: { a: 2, b: 1 },
      }),
    ).toEqual([]);
  });

  it("fails on a new fixed colour, in a listed file or a new one", () => {
    expect(
      problems({ now: { "x.json": { a: 2 } }, found: { a: 3, b: 1 } }),
    ).toEqual([
      "a has 3 fixed colours, and 2 allowed.",
      "b has 1 fixed colour, and none allowed.",
    ]);
  });

  it("fails when a file got better and its number didn't", () => {
    expect(
      problems({ now: { "x.json": { a: 2, b: 1 } }, found: { a: 1 } }),
    ).toEqual([
      "a is down to 1: change its 2 on the list.",
      "b is down to 0: change its 1 on the list.",
    ]);
  });

  it("fails when a number goes up, even if it matches the source", () => {
    expect(
      problems({
        now: { "x.json": { a: 3, b: 1 } },
        before: { "x.json": { a: 2 } },
        found: { a: 3, b: 1 },
      }),
    ).toEqual([
      "a went from 2 to 3 on the list. The lists only get shorter.",
      "b went from 0 to 1 on the list. The lists only get shorter.",
    ]);
  });

  it("fails on a file listed twice", () => {
    expect(
      problems({
        now: { "x.json": { a: 1 }, "y.json": { a: 1 } },
        found: { a: 2 },
      }),
    ).toEqual(["a is listed twice."]);
  });

  const why = (count: number) => ({ count, why: "why" });

  it("doesn't count a file that looks the same in both modes", () => {
    expect(problems({ found: { qr: 2 }, sameInBoth: { qr: why(2) } })).toEqual(
      [],
    );
    expect(
      problems({
        now: { "x.json": { qr: 2 } },
        found: { qr: 2 },
        sameInBoth: { qr: why(2) },
      }),
    ).toEqual(["qr is in same-in-both.json: take it off the list."]);
  });

  it("holds such a file to its count, which only goes down", () => {
    expect(problems({ found: { qr: 3 }, sameInBoth: { qr: why(2) } })).toEqual([
      "qr has 3, and 2 in same-in-both.json.",
    ]);
    expect(problems({ sameInBoth: { qr: why(2) } })).toEqual([
      "qr has 0, and 2 in same-in-both.json.",
    ]);
    expect(
      problems({
        found: { qr: 3 },
        sameInBoth: { qr: why(3) },
        sameInBothBefore: { qr: why(2) },
      }),
    ).toEqual([
      "qr went from 2 to 3 in same-in-both.json. It can only go down.",
    ]);
  });

  it("lets a new file say it looks the same, and not an old one", () => {
    const lists = {
      found: { a: 1 },
      sameInBoth: { a: why(1) },
      sameInBothBefore: {},
    };
    expect(problems({ ...lists, wasThere: () => false })).toEqual([]);
    expect(problems({ ...lists, wasThere: () => true })).toEqual([
      "a can't join same-in-both.json: only a new file can.",
    ]);
  });
});
