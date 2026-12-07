import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { SetupItem } from "../api/types";
import { ClientTabs } from "../clients/ClientTabs";
import { InvitedClientContainer } from "../invited/InvitedClientContainer";
import {
  WEB_SECTIONS,
  buildLibrary,
  checklistSummary,
  overviewSummary,
  readyLines,
  resourceTitle,
} from "../lib/setup";
import { RESOURCE_SETUP_MAX } from "../setup/SectionEditors";
import { SetupContainer } from "../setup/SetupContainer";
import {
  LIBRARY,
  PROFILE_ID,
  currentPath,
  detail,
  fakeApi,
  renderCoach,
  resource,
  setOnline,
} from "./helpers";

/**
 * PER-209: coach web Add client set-up (C11b) and the invited client (C11d)
 * match the canvas: a seventh set-up section, Resources ("6 of 7"); row
 * icons and chevrons on the invited client; "Ready when they accept"; no
 * Settings tab.
 */

const SETUP = "/coach/clients/invited/:profileId/setup/:section?";
const at = (section = "") =>
  `/coach/clients/invited/${PROFILE_ID}/setup${section ? `/${section}` : ""}`;
const INVITED = `/coach/clients/invited/${PROFILE_ID}`;

const pick = (refId: string, sortOrder = 0): SetupItem => ({
  refId,
  config: {},
  sortOrder,
});

beforeEach(() => setOnline(true));
afterEach(() => setOnline(true));

describe("set-up lib: the Resources section", () => {
  const lib = buildLibrary([], [], [], [], LIBRARY);

  it("is listed between Meal plan and Welcome message, seven in all", () => {
    expect(WEB_SECTIONS).toEqual([
      "starter_form",
      "repeating_form",
      "programme",
      "nutrition_target",
      "meal_plan",
      "resource",
      "welcome_message",
    ]);
  });

  it("names resources from the coach's library", () => {
    expect(lib.resources?.size).toBe(3);
    expect(resourceTitle(lib, "res-2")).toBe("Studio booking page");
    expect(resourceTitle(lib, "gone")).toBe("Resource");
    expect(resourceTitle(lib, null)).toBe("Resource");
    expect(buildLibrary([], [], []).resources?.size).toBe(0);
  });

  it("C11b checklist counts them; C11d Overview names them", () => {
    const two = [pick("res-1"), pick("res-2", 1)];
    expect(checklistSummary("resource", [], lib, "Lena Ortiz")).toBe(
      "Not added",
    );
    expect(checklistSummary("resource", two, lib, "Lena Ortiz")).toBe(
      "2 resources",
    );
    expect(overviewSummary("resource", two, lib)).toBe(
      "Shopping list · lean bulk · Studio booking page",
    );
  });

  it("the invite step's ready list ends with the resource count (C11c)", () => {
    const d = detail({
      setup: {
        welcome_message: [
          { refId: null, config: { text: "Hi" }, sortOrder: 0 },
        ],
        resource: [pick("res-1"), pick("res-3", 1)],
      },
    });
    expect(readyLines(d, lib)).toEqual(["Your welcome message", "2 resources"]);
    expect(
      readyLines(detail({ setup: { resource: [pick("res-1")] } }), lib),
    ).toEqual(["1 resource"]);
  });
});

describe("ClientTabs: hidden tabs", () => {
  it("leaves hidden tabs out of the strip", () => {
    render(
      <MemoryRouter>
        <ClientTabs
          selected="Overview"
          open={["Overview"]}
          locked
          lockedReason="opens when Lena accepts"
          hrefFor={() => "#"}
          hidden={["Settings"]}
        />
      </MemoryRouter>,
    );
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(10);
    expect(tabs.map((t) => t.textContent)).not.toContain("Settings");
    expect(tabs[tabs.length - 1].textContent).toBe("Notes");
  });
});

describe("Add client · 2 Set up · Resources (C11b)", () => {
  it("the checklist shows Resources and counts seven sections", async () => {
    const api = fakeApi({
      profileDetail: vi
        .fn()
        .mockResolvedValue(
          detail({ setup: { resource: [pick("res-1"), pick("res-2", 1)] } }),
        ),
    });
    renderCoach(<SetupContainer />, { route: at(), path: SETUP, api });
    const nav = await screen.findByRole("navigation", {
      name: "Set up checklist",
    });
    expect(within(nav).getByText("Resources")).toBeTruthy();
    expect(within(nav).getByText("2 resources")).toBeTruthy();
    expect(within(nav).getByText("1 of 7")).toBeTruthy();
  });

  it("adds a resource from the Library and saves it on moving on", async () => {
    const saved = detail({
      revision: 4,
      setup: { resource: [pick("res-2")] },
    });
    const api = fakeApi({ replaceSection: vi.fn().mockResolvedValue(saved) });
    renderCoach(<SetupContainer />, {
      route: at("resource"),
      path: SETUP,
      api,
    });
    expect(
      await screen.findByRole("heading", { name: "Resources" }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Guides, videos and links from your Library, in Lena's Resources when they accept.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "No resources added. Pick some from your Library, or skip this.",
      ),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Add a resource from your Library" }),
    );
    const list = await screen.findByRole("list", {
      name: "Add a resource from your Library",
    });
    // Every library resource is offered, with its type line.
    expect(within(list).getByText("Link · studio.example")).toBeTruthy();
    expect(within(list).getByText("PDF · 2.4 MB")).toBeTruthy();
    fireEvent.click(
      within(list).getByRole("button", { name: "Add Studio booking page" }),
    );
    // Now chosen: shown above the picker, and no longer offered.
    expect(
      screen.getByRole("button", { name: "Remove Studio booking page" }),
    ).toBeTruthy();
    expect(
      within(list).queryByRole("button", { name: "Add Studio booking page" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Welcome message/ }));
    await waitFor(() =>
      expect(api.replaceSection).toHaveBeenCalledWith(
        PROFILE_ID,
        "resource",
        [{ refId: "res-2", config: {}, sortOrder: 0 }],
        3,
      ),
    );
    await waitFor(() => expect(currentPath()).toBe(at("welcome_message")));
    expect(await screen.findByText("1 resource")).toBeTruthy();
  });

  it("removes a resource and renumbers the rest", async () => {
    const api = fakeApi({
      profileDetail: vi.fn().mockResolvedValue(
        detail({
          setup: {
            resource: [pick("res-1"), pick("res-2", 1), pick("res-3", 2)],
          },
        }),
      ),
      replaceSection: vi.fn().mockResolvedValue(detail({ revision: 4 })),
    });
    renderCoach(<SetupContainer />, {
      route: at("resource"),
      path: SETUP,
      api,
    });
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Remove Shopping list · lean bulk",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: /Welcome message/ }));
    await waitFor(() =>
      expect(api.replaceSection).toHaveBeenCalledWith(
        PROFILE_ID,
        "resource",
        [pick("res-2", 0), pick("res-3", 1)],
        3,
      ),
    );
  });

  it("a resource gone from the Library says so; archived ones aren't offered", async () => {
    const api = fakeApi({
      resources: vi.fn().mockResolvedValue([
        resource({
          id: "res-old",
          title: "Old plan",
          archivedAt: "2026-11-01T00:00:00.000Z",
        }),
      ]),
      profileDetail: vi
        .fn()
        .mockResolvedValue(detail({ setup: { resource: [pick("res-gone")] } })),
    });
    renderCoach(<SetupContainer />, {
      route: at("resource"),
      path: SETUP,
      api,
    });
    expect(await screen.findByText("No longer in your Library")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Remove Resource" }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Add a resource from your Library" }),
    );
    expect(
      await screen.findByText("No resources in your Library yet."),
    ).toBeTruthy();
    expect(screen.queryByText("Old plan")).toBeNull();
  });

  it("stops offering more at the API's limit of 20", async () => {
    const many = Array.from({ length: RESOURCE_SETUP_MAX }, (_, i) =>
      pick(`r-${i}`, i),
    );
    const api = fakeApi({
      profileDetail: vi
        .fn()
        .mockResolvedValue(detail({ setup: { resource: many } })),
    });
    renderCoach(<SetupContainer />, {
      route: at("resource"),
      path: SETUP,
      api,
    });
    expect(
      await screen.findByText(
        "You can add up to 20 resources here. Share more from Lena's Resources tab after they accept.",
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", {
        name: "Add a resource from your Library",
      }),
    ).toBeNull();
  });
});

describe("Invited client (C11d)", () => {
  const ready = detail({
    setup: {
      starter_form: [pick("f-goals")],
      resource: [pick("res-1"), pick("res-2", 1)],
    },
  });

  it("every row has its section icon and a chevron; + Add only when empty", async () => {
    const api = fakeApi({ profileDetail: vi.fn().mockResolvedValue(ready) });
    const { container } = renderCoach(<InvitedClientContainer />, {
      route: INVITED,
      path: "/coach/clients/invited/:profileId",
      api,
    });
    expect(await screen.findByText("Ready when they accept")).toBeTruthy();
    expect(screen.queryByText("Ready when Lena accepts")).toBeNull();
    const rows = Array.from(
      container.querySelectorAll<HTMLButtonElement>(
        ".invited-ready button.row",
      ),
    );
    expect(rows).toHaveLength(7);
    for (const row of rows) {
      const icons = row.querySelectorAll("svg");
      // Section icon first, chevron last.
      expect(icons.length).toBe(2);
      expect(icons[0].classList.contains("s18")).toBe(true);
      expect(icons[1].classList.contains("s16")).toBe(true);
    }
    const resources = screen.getByRole("button", { name: "Open Resources" });
    expect(
      within(resources).getByText(
        "Shopping list · lean bulk · Studio booking page",
      ),
    ).toBeTruthy();
    expect(resources.getAttribute("data-empty")).toBeNull();
    expect(within(resources).queryByText("+ Add")).toBeNull();
    const meal = screen.getByRole("button", { name: "Open Meal plan" });
    expect(meal.getAttribute("data-empty")).toBe("true");
    expect(within(meal).getByText("+ Add")).toBeTruthy();
    // Five empty sections, so five "+ Add".
    expect(screen.getAllByText("+ Add")).toHaveLength(5);
    fireEvent.click(resources);
    expect(currentPath()).toBe(`${INVITED}/setup/resource?from=invited`);
  });

  it("has no Settings tab; Notes is the last tab", async () => {
    const api = fakeApi({ profileDetail: vi.fn().mockResolvedValue(ready) });
    renderCoach(<InvitedClientContainer />, {
      route: INVITED,
      path: "/coach/clients/invited/:profileId",
      api,
    });
    await screen.findByText("Ready when they accept");
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual([
      "Overview",
      "Training",
      "Nutrition",
      "Check-ins",
      "Photos",
      "Body",
      "Habits",
      "Messages",
      "Resources",
      "Notes",
    ]);
  });
});
