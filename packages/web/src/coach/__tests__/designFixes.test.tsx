/**
 * PER-168 and PER-169: coach web layout fixes, checked against the real
 * coach.css. The stylesheet is injected into jsdom (with its custom
 * properties filled in, which jsdom can't resolve), so getComputedStyle reads
 * the rules the browser applies.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { ClientPage } from "../clients/ClientPage";
import { ProgrammeDetailContainer } from "../library/ProgrammeDetailContainer";
import { WorkoutsLibraryContainer } from "../library/WorkoutsLibraryContainer";
import { MealPlansLibraryContainer } from "../nutrition/MealPlansLibraryContainer";
import { ResourcesLibraryContainer } from "../resources/ResourcesLibraryContainer";
import { CLIENT_ID, ROSTER, fakeApi, renderCoach, setOnline } from "./helpers";
import {
  PROGRAMMES,
  WORKOUTS,
  detail,
  fakeLibraryApi,
} from "./libraryFixtures";

// Read from disk: vitest stubs CSS imports (even ?raw) to an empty string.
const raw = readFileSync(join(__dirname, "..", "coach.css"), "utf8");
const vars = new Map(
  [...raw.matchAll(/^\s+(--[\w-]+):\s*([^;]+);/gm)].map((m) => [m[1]!, m[2]!]),
);
const coachCss = raw
  // The font @imports are package specifiers jsdom can't fetch.
  .replace(/^@import[^;]*;$/gm, "")
  .replace(/var\((--[\w-]+)\)/g, (all, name: string) => vars.get(name) ?? all);

let sheet: HTMLStyleElement;
beforeAll(() => {
  sheet = document.createElement("style");
  sheet.textContent = coachCss;
  document.head.appendChild(sheet);
});
afterAll(() => sheet.remove());
beforeEach(() => setOnline(true));
afterEach(() => {
  cleanup();
  setOnline(true);
});

const css = (el: Element) => getComputedStyle(el);
const CYAN = "rgb(34, 211, 238)";
const VIOLET = "rgb(167, 139, 250)";
const isClear = (c: string) => c === "transparent" || c === "rgba(0, 0, 0, 0)";

/**
 * The coach.css value of `prop` that wins for `el` (highest specificity, then
 * last in source). jsdom's own `button { text-align: center }` outranks author
 * rules in its getComputedStyle, so text-align is read from the sheet.
 */
function declared(el: Element, prop: string): string | undefined {
  const spec = (sel: string) => {
    const ids = (sel.match(/#[\w-]+/g) ?? []).length;
    const cls = (sel.match(/[.[:][\w-]+/g) ?? []).length;
    const tags = (sel.match(/(^|[\s>+~])[a-z]+/g) ?? []).length;
    return ids * 10000 + cls * 100 + tags;
  };
  let best: { s: number; v: string } | undefined;
  for (const r of sheet.sheet!.cssRules) {
    if (!(r instanceof CSSStyleRule)) continue;
    const v = r.style.getPropertyValue(prop);
    if (!v) continue;
    for (const sel of r.selectorText.split(",").map((x) => x.trim())) {
      if (!el.matches(sel)) continue;
      const s = spec(sel);
      if (!best || s >= best.s) best = { s, v };
    }
  }
  return best?.v;
}

const openNutrition = (api = fakeApi()) =>
  renderCoach(<ClientPage />, {
    route: `/coach/clients/${CLIENT_ID}/nutrition`,
    path: "/coach/clients/:clientId/:tab?",
    api,
  });

const openProgramme = () =>
  renderCoach(<ProgrammeDetailContainer />, {
    route: "/coach/library/programmes/prog-lean",
    path: "/coach/library/programmes/:programId",
    api: fakeApi({ roster: vi.fn().mockResolvedValue(ROSTER) }),
    library: fakeLibraryApi({
      programmes: vi.fn().mockResolvedValue(PROGRAMMES),
      programme: vi.fn().mockResolvedValue(detail()),
      workouts: vi.fn().mockResolvedValue(WORKOUTS),
    }),
  });

describe("PER-168 · Nutrition tab plan detail sits in the page", () => {
  it("is the middle column of the tab, not a fixed drawer over the tabs", async () => {
    openNutrition();
    await screen.findByText("In Sam’s plans · used 9 days");
    const panel = screen.getByRole("complementary", { name: "Meal plan" });

    // Every client tab is in the strip, Notes and Settings included.
    const tabs = screen.getByRole("tablist");
    expect(within(tabs).getByRole("tab", { name: "Settings" })).toBeTruthy();

    // In normal flow: the panel and everything around it scroll with the page.
    for (let el: Element | null = panel; el; el = el.parentElement) {
      expect(["static", "relative", ""]).toContain(css(el).position);
    }
    expect(css(panel).zIndex).not.toBe("40");
    const fixed = [...document.querySelectorAll(".persistence-coach *")].filter(
      (el) => css(el).position === "fixed",
    );
    expect(fixed).toEqual([]);

    // C3.2a: plans | the opened plan | what they ate, after the tab strip.
    const grid = panel.parentElement!;
    expect(grid.className).toBe("nut-grid");
    expect(css(grid).display).toBe("grid");
    expect([...grid.children].map((c) => c.className)).toEqual([
      "nut-plans",
      "nut-plan",
      "nut-ate",
    ]);
    const [plans, , ate] = [...grid.children] as HTMLElement[];
    expect(within(plans!).getByText("Lean bulk · Rest day")).toBeTruthy();
    // PER-205: a plan without targets of its own uses the client's own.
    expect(within(panel).getByText("Against Sam’s own target")).toBeTruthy();
    expect(
      within(ate!).getByText("5 of 7 days on target · 1 not logged"),
    ).toBeTruthy();
    expect(
      tabs.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("the check-in form panel keeps its own drawer (.side is unchanged)", () => {
    const el = document.createElement("aside");
    el.className = "side";
    document.body.appendChild(el);
    expect(css(el).position).toBe("fixed");
    el.remove();
  });
});

describe("PER-169 · neutral secondary buttons, violet primaries", () => {
  it("a bare .btn is a neutral outline, .v is violet, and nothing is cyan", () => {
    document.body.innerHTML = `<div class="persistence-coach">
      <button class="btn sm" id="bare">x</button>
      <button class="btn ghost sm" id="ghost">x</button>
      <button class="btn v sm" id="v">x</button>
      <button class="btn dang sm" id="dang">x</button></div>`;
    const bare = css(document.getElementById("bare")!);
    expect(isClear(bare.backgroundColor)).toBe(true);
    expect(bare.borderTopStyle).toBe("solid");
    expect(bare.borderTopColor).toBe("rgba(255, 255, 255, 0.16)");
    expect(bare.color).toBe("rgb(244, 244, 248)");
    expect(
      isClear(css(document.getElementById("ghost")!).backgroundColor),
    ).toBe(true);
    const v = css(document.getElementById("v")!);
    expect(v.backgroundColor).toBe(VIOLET);
    expect(isClear(v.borderTopColor)).toBe(true);
    expect(css(document.getElementById("dang")!).backgroundColor).toBe(
      "rgb(248, 113, 113)",
    );
    for (const b of document.querySelectorAll(".btn")) {
      expect(css(b).backgroundColor).not.toBe(CYAN);
    }
    document.body.innerHTML = "";
  });

  it("no coach screen uses a .btn without a variant", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (name === "__tests__") continue;
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith(".tsx")) files.push(p);
      }
    };
    walk(join(__dirname, ".."));
    expect(files.length).toBeGreaterThan(50);
    const bare: string[] = [];
    for (const f of files) {
      for (const m of readFileSync(f, "utf8").matchAll(
        /className="([^"]*)"/g,
      )) {
        const cls = m[1]!.split(/\s+/);
        if (
          cls.includes("btn") &&
          !cls.some((c) => ["v", "ghost", "dang"].includes(c))
        ) {
          bare.push(`${f}: ${m[1]}`);
        }
      }
    }
    expect(bare).toEqual([]);
  });

  it("Workouts: Duplicate is outline, Edit is violet (C12e, PER-211)", async () => {
    renderCoach(<WorkoutsLibraryContainer />, {
      route: "/coach/library/workouts",
      path: "/coach/library/workouts",
      api: fakeApi(),
      library: fakeLibraryApi({
        workouts: vi.fn().mockResolvedValue(WORKOUTS),
      }),
    });
    const dup = await screen.findByRole("button", { name: "Duplicate" });
    expect(dup.className).toBe("btn ghost sm");
    expect(isClear(css(dup).backgroundColor)).toBe(true);
    const edit = screen.getByRole("button", { name: "Edit" });
    expect(css(edit).backgroundColor).toBe(VIOLET);
    // C12e has no "Assign to a client" in the preview.
    expect(screen.queryByRole("button", { name: /Assign/ })).toBeNull();
  });

  it("Programme detail: Duplicate and Edit are outline, Assign is violet", async () => {
    openProgramme();
    const dup = await screen.findByRole("button", { name: "Duplicate" });
    const head = dup.closest("header")!;
    expect(dup.className).toBe("btn ghost sm");
    const edit = within(head).getByRole("button", { name: "Edit" });
    expect(edit.className).toBe("btn ghost sm");
    expect(isClear(css(edit).backgroundColor)).toBe(true);
    const assign = within(head).getByRole("button", { name: "Assign" });
    expect(css(assign).backgroundColor).toBe(VIOLET);
  });

  it("Resources library: Add link is outline, Upload is violet", async () => {
    renderCoach(<ResourcesLibraryContainer />, {
      route: "/coach/library/resources",
      path: "/coach/library/resources",
      api: fakeApi(),
    });
    const add = await screen.findByRole("button", { name: "Add link" });
    expect(add.className).toBe("btn ghost sm");
    expect(isClear(css(add).backgroundColor)).toBe(true);
    expect(
      css(screen.getByRole("button", { name: "Upload" })).backgroundColor,
    ).toBe(VIOLET);
  });
});

describe("PER-169 · list rows are left-aligned", () => {
  const expectLeft = (row: HTMLElement) => {
    expect(row.className).toBe("tx lk quiet");
    expect(row.getAttribute("style")).toBeNull();
    expect(css(row).flexDirection).toBe("column");
    // .lk centres its children; inside a row they start on the left.
    expect(css(row).alignItems).toBe("flex-start");
    expect(declared(row, "text-align")).toBe("left");
  };

  it("meal-plan library rows", async () => {
    renderCoach(<MealPlansLibraryContainer />, {
      route: "/coach/library/meal-plans",
      path: "/coach/library/meal-plans",
      api: fakeApi(),
    });
    // PER-210 (C5a): the plans are a C12a table; names start on the left.
    const name = await screen.findByRole("button", {
      name: "Lean bulk · Training day",
    });
    expect(name.className).toBe("lib-name");
    expect(name.getAttribute("style")).toBeNull();
    expect(name.closest("td")).toBeTruthy();
    expect(
      readFileSync(join(__dirname, "..", "library", "library.css"), "utf8"),
    ).toMatch(/\.lib-name \{[^}]*text-align: left;/);
  });

  it("Nutrition plan rows", async () => {
    openNutrition();
    await screen.findByText("In Sam’s plans · used 9 days");
    const plans = document.querySelector(".nut-plans") as HTMLElement;
    // PER-205 (C3.2a): the plans are bordered cards.
    const rows = plans.querySelectorAll<HTMLElement>("button.nut-card");
    expect(rows.length).toBe(2);
    rows.forEach((r) => expect(r.getAttribute("style")).toBeNull());
    expect(
      readFileSync(join(__dirname, "../nutrition/nutrition.css"), "utf8"),
    ).toMatch(/\.nut-card \{[^}]*text-align: left;/);
  });

  it("Programme detail workouts (C12b rows, PER-211)", async () => {
    // These rows are styled by library.css, so add it beside coach.css.
    const lib = document.createElement("style");
    lib.textContent = readFileSync(
      join(__dirname, "..", "library", "library.css"),
      "utf8",
    ).replace(
      /var\((--[\w-]+)\)/g,
      (all, name: string) => vars.get(name) ?? all,
    );
    document.head.appendChild(lib);
    try {
      openProgramme();
      await screen.findByRole("button", { name: "Duplicate" });
      const rows = document.querySelectorAll<HTMLElement>(".lib-wrow > button");
      expect(rows.length).toBeGreaterThan(0);
      rows.forEach((row) => {
        expect(row.getAttribute("style")).toBeNull();
        expect(css(row).display).toBe("flex");
        // jsdom does not cascade text-align onto buttons; read library.css.
        const align = [...lib.sheet!.cssRules]
          .filter((r): r is CSSStyleRule => r instanceof CSSStyleRule)
          .filter((r) => row.matches(r.selectorText))
          .map((r) => r.style.getPropertyValue("text-align"))
          .filter(Boolean);
        expect(align).toEqual(["left"]);
        const tx = row.querySelector<HTMLElement>(".tx")!;
        expect(css(tx).flexDirection).toBe("column");
      });
    } finally {
      lib.remove();
    }
  });

  it("a plain .lk keeps its centred icon and label", () => {
    document.body.innerHTML = `<div class="persistence-coach"><button class="lk" id="lk">x</button></div>`;
    expect(css(document.getElementById("lk")!).alignItems).toBe("center");
    expect(declared(document.getElementById("lk")!, "text-align")).toBe(
      undefined,
    );
    document.body.innerHTML = "";
  });
});

describe("PER-169 · the page glow keeps the canvas frame's size", () => {
  it("is a 900px-tall, non-repeating layer, not a share of the growing root", () => {
    const rule = [...sheet.sheet!.cssRules].find(
      (r): r is CSSStyleRule =>
        r instanceof CSSStyleRule && r.selectorText === ".persistence-coach",
    )!;
    const bg = rule.style.getPropertyValue("background");
    expect(bg).toMatch(/radial-gradient\(\s*70% 40% at 55% 0%/);
    // Positioned top-left (jsdom drops the default "0 0"), 900px tall.
    expect(bg).toMatch(/\) \/ 100% 900px no-repeat, /);
    expect(rule.style.getPropertyValue("min-height")).toBe("100dvh");
  });
});
