import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClient } from "@tanstack/react-query";
import type { SetupItem } from "../api/types";
import { ClientTabs } from "../clients/ClientTabs";
import { InvitedClientContainer } from "../invited/InvitedClientContainer";
import { InviteContainer } from "../invite/InviteContainer";
import {
  WEB_SECTIONS,
  buildLibrary,
  checklistCount,
  checklistSummary,
  overviewSummary,
  liveResourceItems,
  readyLines,
  resourceTitle,
  libraryFailedText,
  libraryLoading,
  resourceStale,
} from "../lib/setup";
import { saveFailureKey, saveFailureMessage } from "../setup/saveFailure";
import { RESOURCE_SETUP_MAX } from "../setup/SectionEditors";
import { SetupContainer } from "../setup/SetupContainer";
import {
  LIBRARY,
  apiError,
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
    // Not loaded yet: no map, so nothing reads as "gone".
    expect(buildLibrary([], [], []).resources).toBeUndefined();
    expect(buildLibrary([], [], [], [], []).resources?.size).toBe(0);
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
    expect(await screen.findByText(resourceStale())).toBeTruthy();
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
      resources: vi
        .fn()
        .mockResolvedValue(
          Array.from({ length: RESOURCE_SETUP_MAX + 1 }, (_, i) =>
            resource({ id: `r-${i}`, title: `Guide ${i}` }),
          ),
        ),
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

// ─── Inspector Brad leads on #656 ────────────────────────────────────────────

const ARCHIVED = resource({
  id: "res-old",
  title: "Old plan",
  archivedAt: "2026-11-01T00:00:00.000Z",
});

describe("stale resources are never sent (lead 1)", () => {
  it("liveResourceItems keeps the coach's live resources, renumbered", () => {
    expect(
      liveResourceItems(
        [pick("res-old"), pick("res-1", 1), pick("gone", 2), pick("res-2", 3)],
        [...LIBRARY, ARCHIVED],
      ),
    ).toEqual([pick("res-1", 0), pick("res-2", 1)]);
    expect(
      liveResourceItems([{ refId: null, config: {}, sortOrder: 0 }], LIBRARY),
    ).toEqual([]);
  });

  it("moving on saves the new pick without the archived and deleted ones", async () => {
    const api = fakeApi({
      resources: vi.fn().mockResolvedValue([...LIBRARY, ARCHIVED]),
      profileDetail: vi.fn().mockResolvedValue(
        detail({
          setup: {
            resource: [pick("res-old"), pick("res-1", 1), pick("gone", 2)],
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
    // Both stale rows say so, and can be removed.
    expect(await screen.findAllByText(resourceStale())).toHaveLength(2);
    expect(
      screen.getByRole("button", { name: "Remove Old plan" }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Add a resource from your Library" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Add Studio booking page" }),
    );
    fireEvent.click(screen.getByRole("button", { name: /Welcome message/ }));
    await waitFor(() =>
      expect(api.replaceSection).toHaveBeenCalledWith(
        PROFILE_ID,
        "resource",
        [pick("res-1", 0), pick("res-2", 1)],
        3,
      ),
    );
  });

  it("the background save on leaving sends live picks only; a failure shows on the invited page", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const api = fakeApi({
      resources: vi.fn().mockResolvedValue([...LIBRARY, ARCHIVED]),
      profileDetail: vi
        .fn()
        .mockResolvedValue(detail({ setup: { resource: [pick("res-old")] } })),
      replaceSection: vi.fn().mockRejectedValue(apiError(500, null)),
    });
    const setup = renderCoach(<SetupContainer />, {
      route: at("resource"),
      path: SETUP,
      api,
      queryClient,
    });
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Add a resource from your Library",
      }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Add Studio booking page" }),
    );
    // Leave by the rail: no save of its own, so the unmount saves.
    setup.unmount();
    await waitFor(() =>
      expect(api.replaceSection).toHaveBeenCalledWith(
        PROFILE_ID,
        "resource",
        [pick("res-2", 0)],
        3,
      ),
    );
    await waitFor(() =>
      expect(queryClient.getQueryData(saveFailureKey(PROFILE_ID))).toEqual([
        "resource",
      ]),
    );
    const invited = renderCoach(<InvitedClientContainer />, {
      route: INVITED,
      path: "/coach/clients/invited/:profileId",
      api,
      queryClient,
    });
    expect(
      await screen.findByText(
        "Your changes to Resources didn't save when you left set-up. Open it to make the changes again.",
      ),
    ).toBeTruthy();
    // Shown for that visit: leaving clears it.
    invited.unmount();
    expect(queryClient.getQueryData(saveFailureKey(PROFILE_ID))).toEqual([]);
  });

  it("a background save that loses a conflict is recorded too, and shows on set-up", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const changed = detail({
      revision: 5,
      setup: { resource: [pick("res-3")] },
    });
    const api = fakeApi({
      replaceSection: vi
        .fn()
        .mockRejectedValue(
          apiError(409, { code: "revision_conflict", current: changed }),
        ),
    });
    const first = renderCoach(<SetupContainer />, {
      route: at("resource"),
      path: SETUP,
      api,
      queryClient,
    });
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Add a resource from your Library",
      }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Add Studio booking page" }),
    );
    first.unmount();
    await waitFor(() =>
      expect(queryClient.getQueryData(saveFailureKey(PROFILE_ID))).toEqual([
        "resource",
      ]),
    );
    renderCoach(<SetupContainer />, {
      route: at("welcome_message"),
      path: SETUP,
      api,
      queryClient,
    });
    expect(
      await screen.findByText(/Your changes to Resources didn't save/),
    ).toBeTruthy();
  });

  it("a retry on the newer revision that fails is recorded", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    // Another section changed: this one is as the draft found it, so the
    // save is retried once on the new revision, which fails.
    const moved = detail({ revision: 5 });
    const replaceSection = vi
      .fn()
      .mockRejectedValueOnce(
        apiError(409, { code: "revision_conflict", current: moved }),
      )
      .mockRejectedValueOnce(apiError(0, null, true));
    const api = fakeApi({ replaceSection });
    const first = renderCoach(<SetupContainer />, {
      route: at("resource"),
      path: SETUP,
      api,
      queryClient,
    });
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Add a resource from your Library",
      }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Add Studio booking page" }),
    );
    first.unmount();
    await waitFor(() => expect(replaceSection).toHaveBeenCalledTimes(2));
    expect(replaceSection.mock.calls[1][3]).toBe(5);
    await waitFor(() =>
      expect(queryClient.getQueryData(saveFailureKey(PROFILE_ID))).toEqual([
        "resource",
      ]),
    );
  });

  it("names several failed sections", () => {
    expect(
      saveFailureMessage(["resource", "welcome_message", "meal_plan"]),
    ).toBe(
      "Your changes to Resources, Welcome message and Meal plan didn't save when you left set-up. Open them to make the changes again.",
    );
  });
});

describe("library loading and failed (lead 2)", () => {
  it("while the library loads, saved resources say so, not 'gone'", async () => {
    const api = fakeApi({
      resources: vi.fn().mockReturnValue(new Promise(() => {})),
      profileDetail: vi
        .fn()
        .mockResolvedValue(detail({ setup: { resource: [pick("res-1")] } })),
    });
    renderCoach(<SetupContainer />, {
      route: at("resource"),
      path: SETUP,
      api,
    });
    expect(
      await screen.findByRole("heading", { name: "Resources" }),
    ).toBeTruthy();
    // On the row and in place of the picker.
    expect(screen.getAllByText(libraryLoading())).toHaveLength(2);
    expect(screen.queryByText(resourceStale())).toBeNull();
    expect(screen.queryByText("No resources in your Library yet.")).toBeNull();
    expect(
      screen.queryByRole("button", {
        name: "Add a resource from your Library",
      }),
    ).toBeNull();
  });

  it("a library that failed to load says so and can be tried again", async () => {
    const resources = vi
      .fn()
      .mockRejectedValueOnce(apiError(500, null))
      .mockResolvedValue(LIBRARY);
    const api = fakeApi({
      resources,
      profileDetail: vi
        .fn()
        .mockResolvedValue(detail({ setup: { resource: [pick("res-1")] } })),
    });
    renderCoach(<SetupContainer />, {
      route: at("resource"),
      path: SETUP,
      api,
    });
    // On the row and in place of the picker.
    expect(await screen.findAllByText(libraryFailedText())).toHaveLength(2);
    expect(screen.queryByText(resourceStale())).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("PDF · 2.4 MB")).toBeTruthy();
    expect(resources).toHaveBeenCalledTimes(2);
  });

  it("a save while the library is loading sends the picks as they are", async () => {
    const api = fakeApi({
      resources: vi.fn().mockReturnValue(new Promise(() => {})),
      profileDetail: vi
        .fn()
        .mockResolvedValue(
          detail({ setup: { resource: [pick("res-1"), pick("res-2", 1)] } }),
        ),
      replaceSection: vi.fn().mockResolvedValue(detail({ revision: 4 })),
    });
    renderCoach(<SetupContainer />, {
      route: at("resource"),
      path: SETUP,
      api,
    });
    const removes = await screen.findAllByRole("button", {
      name: "Remove Resource",
    });
    fireEvent.click(removes[0]);
    fireEvent.click(screen.getByRole("button", { name: /Welcome message/ }));
    // Nothing is dropped as "stale" before the library has loaded.
    await waitFor(() =>
      expect(api.replaceSection).toHaveBeenCalledWith(
        PROFILE_ID,
        "resource",
        [pick("res-2", 0)],
        3,
      ),
    );
  });

  it("the invited Overview counts resources until the library loads", async () => {
    const api = fakeApi({
      resources: vi.fn().mockReturnValue(new Promise(() => {})),
      profileDetail: vi
        .fn()
        .mockResolvedValue(
          detail({ setup: { resource: [pick("res-1"), pick("res-2", 1)] } }),
        ),
    });
    renderCoach(<InvitedClientContainer />, {
      route: INVITED,
      path: "/coach/clients/invited/:profileId",
      api,
    });
    const row = await screen.findByRole("button", { name: "Open Resources" });
    expect(within(row).getByText("2 resources")).toBeTruthy();
    expect(within(row).queryByText(/Resource · Resource/)).toBeNull();
  });
});

describe("picker copy once everything is added (lead 3)", () => {
  it("says every resource is added, not that the Library is empty", async () => {
    const api = fakeApi({
      profileDetail: vi.fn().mockResolvedValue(
        detail({
          setup: {
            resource: [pick("res-1"), pick("res-2", 1), pick("res-3", 2)],
          },
        }),
      ),
    });
    renderCoach(<SetupContainer />, {
      route: at("resource"),
      path: SETUP,
      api,
    });
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Add a resource from your Library",
      }),
    );
    expect(
      await screen.findByText("You've added every resource in your Library."),
    ).toBeTruthy();
    expect(screen.queryByText("No resources in your Library yet.")).toBeNull();
  });
});

describe("the Overview and invite step leave out stale resources (#656 round 3)", () => {
  const withArchived = buildLibrary([], [], [], [], [...LIBRARY, ARCHIVED]);
  const stale = [pick("res-1"), pick("res-old", 1), pick("gone", 2)];

  it("names and counts only the resources the client will get", () => {
    expect(overviewSummary("resource", stale, withArchived)).toBe(
      "Shopping list · lean bulk",
    );
    expect(checklistSummary("resource", stale, withArchived, "Lena")).toBe(
      "1 resource",
    );
    expect(
      readyLines(detail({ setup: { resource: stale } }), withArchived),
    ).toEqual(["1 resource"]);
  });

  it("reads Not added, with no ready line, when every pick is stale", () => {
    const allStale = [pick("res-old"), pick("gone", 1)];
    expect(overviewSummary("resource", allStale, withArchived)).toBe(
      "Not added",
    );
    expect(checklistSummary("resource", allStale, withArchived, "Lena")).toBe(
      "Not added",
    );
    expect(
      readyLines(detail({ setup: { resource: allStale } }), withArchived),
    ).toEqual([]);
  });

  it("counts every pick while the library hasn't loaded", () => {
    const notLoaded = buildLibrary([], [], [], []);
    expect(overviewSummary("resource", stale, notLoaded)).toBe("3 resources");
    expect(checklistSummary("resource", stale, notLoaded, "Lena")).toBe(
      "3 resources",
    );
    expect(
      readyLines(detail({ setup: { resource: stale } }), notLoaded),
    ).toEqual(["3 resources"]);
  });
});

// ─── Inspector Brad round 4 ──────────────────────────────────────────────────

describe("invite step leaves out stale resources (round 4, lead 1)", () => {
  const INVITE = `/coach/clients/invited/${PROFILE_ID}/invite`;
  const renderInvite = (resource: SetupItem[]) => {
    const api = fakeApi({
      resources: vi.fn().mockResolvedValue([...LIBRARY, ARCHIVED]),
      profileDetail: vi.fn().mockResolvedValue(
        detail({
          setup: {
            welcome_message: [
              { refId: null, config: { text: "Hi" }, sortOrder: 0 },
            ],
            resource,
          },
        }),
      ),
    });
    renderCoach(<InviteContainer />, {
      route: INVITE,
      path: "/coach/clients/invited/:profileId/invite",
      api,
    });
    return api;
  };

  it("one live pick and one archived pick read as 1 resource", async () => {
    const api = renderInvite([pick("res-1"), pick("res-old", 1)]);
    expect(await screen.findByText("Your welcome message")).toBeTruthy();
    await waitFor(() => expect(api.resources).toHaveBeenCalled());
    expect(await screen.findByText("1 resource")).toBeTruthy();
    expect(screen.queryByText("2 resources")).toBeNull();
  });

  it("only archived or deleted picks give no resource line", async () => {
    const api = renderInvite([pick("res-old"), pick("gone", 1)]);
    expect(await screen.findByText("Your welcome message")).toBeTruthy();
    await waitFor(() => expect(api.resources).toHaveBeenCalled());
    // Once the library has loaded, the count goes.
    await waitFor(() =>
      expect(screen.queryByText(/\d+ resources?$/)).toBeNull(),
    );
  });
});

describe("an all-stale Resources row reads as not added (round 4, lead 2)", () => {
  const stale = () =>
    fakeApi({
      resources: vi.fn().mockResolvedValue([...LIBRARY, ARCHIVED]),
      profileDetail: vi.fn().mockResolvedValue(
        detail({
          setup: {
            starter_form: [pick("f-goals")],
            resource: [pick("res-old"), pick("gone", 1)],
          },
        }),
      ),
    });

  it("set-up: no tick and not counted", async () => {
    renderCoach(<SetupContainer />, { route: at(), path: SETUP, api: stale() });
    const nav = await screen.findByRole("navigation", {
      name: "Set up checklist",
    });
    const row = await within(nav).findByRole("button", { name: /Resources/ });
    await waitFor(() =>
      expect(within(row).getByLabelText("Not added")).toBeTruthy(),
    );
    expect(within(row).queryByLabelText("Added")).toBeNull();
    expect(within(row).getByText("Not added")).toBeTruthy();
    expect(within(nav).getByText("1 of 7")).toBeTruthy();
  });

  it("invited Overview: + Add on the Resources row", async () => {
    renderCoach(<InvitedClientContainer />, {
      route: INVITED,
      path: "/coach/clients/invited/:profileId",
      api: stale(),
    });
    const row = await screen.findByRole("button", { name: "Open Resources" });
    await waitFor(() => expect(row.getAttribute("data-empty")).toBe("true"));
    expect(within(row).getByText("+ Add")).toBeTruthy();
    expect(within(row).getByText("Not added")).toBeTruthy();
  });

  it("checklistCount counts only live resources once the library has loaded", () => {
    const d = detail({
      setup: {
        starter_form: [pick("f-goals")],
        resource: [pick("res-old")],
      },
    });
    const sections = ["starter_form", "resource"] as const;
    expect(checklistCount(d, sections)).toEqual({ done: 2, total: 2 });
    expect(
      checklistCount(d, sections, buildLibrary([], [], [], [], [ARCHIVED])),
    ).toEqual({ done: 1, total: 2 });
    expect(
      checklistCount(
        detail({ setup: { resource: [pick("res-1")] } }),
        sections,
        buildLibrary([], [], [], [], LIBRARY),
      ),
    ).toEqual({ done: 1, total: 2 });
  });
});
