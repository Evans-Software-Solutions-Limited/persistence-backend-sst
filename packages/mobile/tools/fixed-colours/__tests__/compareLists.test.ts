import {
  type Lists,
  listProblems,
  lowered,
  renamed,
  renamesIn,
} from "../compareLists";

const problems = (over: Partial<Lists>) =>
  listProblems({
    now: {},
    before: null,
    found: {},
    sameInBoth: {},
    sameInBothBefore: null,
    nameBefore: (file) => file,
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
    expect(problems({ ...lists, nameBefore: () => undefined })).toEqual([]);
    expect(problems({ ...lists, nameBefore: (file) => file })).toEqual([
      "a can't join same-in-both.json: only a new file can.",
    ]);
  });

  describe("a renamed file", () => {
    const renames = renamesIn("R100\told\tnew\nM\tother\nA\tadded\n");
    const moved = (over: Partial<Lists>) =>
      problems({
        before: { "train.json": { old: 12, other: 3 } },
        nameBefore: (file) =>
          renames.get(file) ?? (file === "added" ? undefined : file),
        ...over,
      });

    it("keeps its number under its new name", () => {
      expect(
        moved({
          now: { "train.json": { new: 12, other: 3 } },
          found: { new: 12, other: 3 },
        }),
      ).toEqual([]);
    });

    it("can't bring a new colour with it", () => {
      expect(
        moved({
          now: { "train.json": { new: 12, other: 3 } },
          found: { new: 13, other: 3 },
        }),
      ).toEqual(["new has 13 fixed colours, and 12 allowed."]);
      expect(
        moved({
          now: { "train.json": { new: 13, other: 3 } },
          found: { new: 13, other: 3 },
        }),
      ).toEqual([
        "new went from 12 to 13 on the list. The lists only get shorter.",
      ]);
    });

    it("can move to another area's list as well", () => {
      expect(
        moved({
          now: { "train.json": { other: 3 }, "you.json": { new: 12 } },
          found: { new: 12, other: 3 },
        }),
      ).toEqual([]);
      expect(
        moved({
          now: { "train.json": { other: 3 }, "you.json": { new: 13 } },
          found: { new: 13, other: 3 },
        }),
      ).toEqual([
        "new went from 12 to 13 on the list. The lists only get shorter.",
      ]);
    });

    it("doesn't leave its number behind for the old name, or lend it to a new file", () => {
      expect(
        moved({
          now: { "train.json": { old: 12, new: 12, other: 3 } },
          found: { new: 12, other: 3 },
        }),
      ).toEqual(["old is down to 0: change its 12 on the list."]);
      expect(
        moved({
          now: { "train.json": { new: 12, other: 3, added: 1 } },
          found: { new: 12, other: 3, added: 1 },
        }),
      ).toEqual([
        "added went from 0 to 1 on the list. The lists only get shorter.",
      ]);
    });

    it("keeps its place, and its count, in same-in-both.json", () => {
      const lists = { sameInBothBefore: { old: why(2) }, before: null };
      expect(
        moved({ ...lists, found: { new: 2 }, sameInBoth: { new: why(2) } }),
      ).toEqual([]);
      expect(
        moved({ ...lists, found: { new: 3 }, sameInBoth: { new: why(3) } }),
      ).toEqual([
        "new went from 2 to 3 in same-in-both.json. It can only go down.",
      ]);
    });

    it("can't leave a list for same-in-both.json by being renamed", () => {
      expect(
        moved({
          found: { new: 12 },
          sameInBoth: { new: why(12) },
          sameInBothBefore: {},
        }),
      ).toEqual(["new can't join same-in-both.json: only a new file can."]);
    });

    it("is renamed in same-in-both.json by --write, with its count", () => {
      expect(renamed({ old: why(2), other: why(1) }, renames)).toEqual({
        new: why(2),
        other: why(1),
      });
    });

    it("is renamed on its list by --write, which only lowers", () => {
      const list = { old: 12, other: 3, done: 4 };
      expect(lowered(list, { new: 14, other: 1, added: 5 }, renames)).toEqual({
        new: 12,
        other: 1,
      });
    });
  });
});
