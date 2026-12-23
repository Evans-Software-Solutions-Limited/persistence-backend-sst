import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { ClientPage } from "../clients/ClientPage";
import { ClientsListContainer } from "../clients/ClientsListContainer";
import { ClientsListView } from "../clients/ClientsList";
import { ClientOverviewView } from "../clients/ClientOverview";
import { ClientTrainingView } from "../clients/ClientTraining";
import { t } from "@persistence/i18n";
import { NOT_YET_KEY } from "../clients/frame";
import {
  CLIENT_ID,
  ROSTER,
  currentPath,
  fakeApi,
  renderCoach,
} from "./helpers";

/** PER-151: the C3 Overview, C3.1 Training and C8 expandable-row frames. */

const PATH = "/coach/clients/:clientId/:tab?";
const SAM = ROSTER.data[0]!;

afterEach(() => cleanup());

const slotTitles = (frame: HTMLElement) =>
  within(frame)
    .getAllByRole("heading", { level: 2 })
    .map((h) => h.textContent);

describe("Client Overview (C3)", () => {
  it("the bare client URL opens Overview, selected in the tab strip", async () => {
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}`,
      path: PATH,
      api: fakeApi(),
    });
    await waitFor(() =>
      expect(currentPath()).toBe(`/coach/clients/${CLIENT_ID}/overview`),
    );
    expect(
      (await screen.findByRole("tab", { name: "Overview" })).getAttribute(
        "aria-selected",
      ),
    ).toBe("true");
    expect(screen.getByRole("tab", { name: "Training" })).toBeTruthy();
  });

  it("an unknown tab opens Overview", async () => {
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/nope`,
      path: PATH,
      api: fakeApi(),
    });
    await waitFor(() =>
      expect(currentPath()).toBe(`/coach/clients/${CLIENT_ID}/overview`),
    );
  });

  it("lays out the sections in the canvas order", async () => {
    const { container } = renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/overview`,
      path: PATH,
      api: fakeApi(),
    });
    await screen.findByRole("heading", { name: "Sam Patel" });
    const frame = container.querySelector<HTMLElement>(
      '[data-frame="client-overview"]',
    )!;
    expect(slotTitles(frame)).toEqual([
      "This week",
      "AI weekly summary",
      "Training · last 7 days",
      "Programmes",
      "Body",
      "Nutrition",
      "Latest check-in",
      "Progress photos",
      "Habits · 7 days",
      "Coach notes",
    ]);
    // Nothing waits: PER-128 fills the AI summary, PER-142 Muscles, PER-127
    // This week, PER-159 the rest, PER-203 Programmes, PER-219 Nutrition.
    expect(within(frame).queryAllByText(t(NOT_YET_KEY))).toHaveLength(0);
    expect(
      await within(frame).findByText(/First week, too early to say\./),
    ).toBeTruthy();
  });

  it("section links go to the client's tabs", async () => {
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/overview`,
      path: PATH,
      api: fakeApi(),
    });
    const compare = await screen.findByRole("link", { name: "Compare" });
    expect(compare.getAttribute("href")).toBe(
      `/coach/clients/${CLIENT_ID}/photos`,
    );
    expect(
      screen.getByRole("link", { name: "Check-ins" }).getAttribute("href"),
    ).toBe(`/coach/clients/${CLIENT_ID}/check-ins`);
    expect(
      screen.getByRole("link", { name: "Nutrition" }).getAttribute("href"),
    ).toBe(`/coach/clients/${CLIENT_ID}/nutrition`);
    const trainingLinks = screen
      .getAllByRole("link", { name: "Training" })
      .filter((a) => a.getAttribute("role") !== "tab");
    // Training · last 7 days; Programmes has Assign instead (K2a).
    expect(trainingLinks).toHaveLength(1);
    // PER-218: Body, Habits and Notes link to their tabs.
    for (const [name, segment] of [
      ["Body", "body"],
      ["Habits", "habits"],
      ["Notes", "notes"],
    ])
      expect(screen.getByRole("link", { name }).getAttribute("href")).toBe(
        `/coach/clients/${CLIENT_ID}/${segment}`,
      );
    fireEvent.click(trainingLinks[0]!);
    expect(currentPath()).toBe(`/coach/clients/${CLIENT_ID}/training`);
  });

  it("a filled slot replaces its placeholder section", () => {
    const { container } = render(
      <MemoryRouter>
        <ClientOverviewView
          client={{ ...SAM, programLabel: null }}
          slots={{
            thisWeek: <p>band from PER-127</p>,
            aiSummary: <p>grid from PER-128</p>,
            programmes: <p>programmes from PER-203</p>,
          }}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("band from PER-127")).toBeTruthy();
    expect(screen.getByText("grid from PER-128")).toBeTruthy();
    expect(screen.getByText("programmes from PER-203")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "This week" })).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "AI weekly summary" }),
    ).toBeNull();
    expect(container.querySelector('[data-slot="programmes"]')).toBeNull();
    expect(screen.queryByRole("heading", { name: "Programmes" })).toBeNull();
  });

  it("still loads and fails like the other tabs", async () => {
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/overview`,
      path: PATH,
      api: fakeApi({ roster: vi.fn().mockRejectedValue(new Error("x")) }),
    });
    expect(
      await screen.findByText("We couldn't load this client."),
    ).toBeTruthy();
  });
});

describe("Client Training (C3.1)", () => {
  it("opens from the tab strip with its sections", async () => {
    const { container } = renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/overview`,
      path: PATH,
      api: fakeApi(),
    });
    fireEvent.click(await screen.findByRole("tab", { name: "Training" }));
    expect(currentPath()).toBe(`/coach/clients/${CLIENT_ID}/training`);
    const frame = await waitFor(() => {
      const f = container.querySelector<HTMLElement>(
        '[data-frame="client-training"]',
      );
      expect(f).not.toBeNull();
      return f!;
    });
    expect(slotTitles(frame)).toEqual([
      "Programmes",
      "Last 7 days",
      "Coach changes",
      "Muscles",
      "Records",
    ]);
    // PER-140 fills Programmes (no programmes in the default fake).
    expect(await within(frame).findByText("No programme yet.")).toBeTruthy();
    // PER-142 fills Muscles and PER-159 the rest: nothing waits.
    expect(within(frame).queryAllByText(t(NOT_YET_KEY))).toHaveLength(0);
  });

  it("filled slots replace their sections, Programmes included", () => {
    render(
      <MemoryRouter>
        <ClientTrainingView
          client={SAM}
          slots={{
            programmes: <p>programmes from PER-140</p>,
            muscles: <p>map from PER-142</p>,
          }}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("programmes from PER-140")).toBeTruthy();
    expect(screen.getByText("map from PER-142")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Programmes" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Muscles" })).toBeNull();
    expect(screen.getAllByText(t(NOT_YET_KEY))).toHaveLength(3);
  });

  it("no programme yet", () => {
    render(
      <MemoryRouter>
        <ClientTrainingView client={{ ...SAM, programLabel: null }} />
      </MemoryRouter>,
    );
    expect(screen.getByText("No programme")).toBeTruthy();
  });
});

describe("Clients list expandable rows (C8a)", () => {
  const open = () =>
    renderCoach(<ClientsListContainer />, {
      route: "/coach/clients",
      path: "/coach/clients",
      api: fakeApi(),
    });

  it("the expand control opens the row's area and closes it again", async () => {
    open();
    const toggle = await screen.findByRole("button", {
      name: "Show more for Sam Patel",
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    const hide = screen.getByRole("button", {
      name: "Hide more for Sam Patel",
    });
    expect(hide.getAttribute("aria-expanded")).toBe("true");
    const area = document.getElementById(hide.getAttribute("aria-controls")!)!;
    expect(
      within(area)
        .getAllByRole("heading", { level: 2 })
        .map((h) => h.textContent),
    ).toEqual(["AI weekly summary"]);
    // PER-202: the right column opens with THIS WEEK's day circles.
    expect(
      within(area).getByRole("heading", { level: 3, name: "This week" }),
    ).toBeTruthy();
    expect(await within(area).findByLabelText("Mon: rest")).toBeTruthy();
    // PER-128 fills the AI summary (a first week here) and PER-142 the
    // muscles slot (no training this week here): nothing waits.
    expect(within(area).queryAllByText(t(NOT_YET_KEY))).toHaveLength(0);
    expect(
      await within(area).findByText(/First week, too early to say\./),
    ).toBeTruthy();
    expect(
      await within(area).findByText("No training logged in the last 7 days."),
    ).toBeTruthy();
    // Expanding doesn't open the client.
    expect(currentPath()).toBe("/coach/clients");
    fireEvent.click(hide);
    expect(document.getElementById(`client-row-${CLIENT_ID}`)).toBeNull();
  });

  it("Open goes to the client", async () => {
    open();
    fireEvent.click(
      await screen.findByRole("button", { name: "Show more for Sam Patel" }),
    );
    const openSam = screen.getByRole("link", { name: "Open Sam" });
    expect(openSam.getAttribute("href")).toBe(`/coach/clients/${CLIENT_ID}`);
    fireEvent.click(openSam);
    expect(currentPath()).toBe(`/coach/clients/${CLIENT_ID}`);
  });

  it("Message opens the client's Messages tab, as the client header does", async () => {
    open();
    fireEvent.click(
      await screen.findByRole("button", { name: "Show more for Sam Patel" }),
    );
    const message = screen.getByRole("link", { name: "Message" });
    expect(message.getAttribute("href")).toBe(
      `/coach/clients/${CLIENT_ID}/messages`,
    );
    fireEvent.click(message);
    expect(currentPath()).toBe(`/coach/clients/${CLIENT_ID}/messages`);
  });

  it("clicking the row (not its controls) opens the client", async () => {
    open();
    const cell = await screen.findByText("Lean bulk · Wk 6 / 12");
    fireEvent.click(cell);
    expect(currentPath()).toBe(`/coach/clients/${CLIENT_ID}`);
  });

  it("one row open at a time, with slots filled by their tickets", () => {
    const second = {
      clientId: "c2",
      name: "Priya Shah",
      initials: "PS",
      programmes: [],
      lastActive: "2h",
    };
    const first = {
      clientId: CLIENT_ID,
      name: "Sam Patel",
      initials: "SP",
      programmes: ["Lean bulk"],
      lastActive: null,
    };
    const rowSlots = vi.fn((id: string) => ({
      aiSummary: <p>summary for {id}</p>,
      muscles: <p>map for {id}</p>,
    }));
    render(
      <MemoryRouter>
        <ClientsListView
          invited={[]}
          active={[first, second]}
          busyId={null}
          error={null}
          offlineAsOf={null}
          onResend={() => {}}
          expandedId="c2"
          rowSlots={rowSlots}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("summary for c2")).toBeTruthy();
    expect(screen.getByText("map for c2")).toBeTruthy();
    expect(screen.queryByText(`summary for ${CLIENT_ID}`)).toBeNull();
    expect(rowSlots).toHaveBeenCalledWith("c2");
    expect(screen.queryByText(t(NOT_YET_KEY))).toBeNull();
    expect(screen.getByRole("link", { name: "Open Priya" })).toBeTruthy();
    // Without handlers the controls are inert rather than throwing.
    fireEvent.click(
      screen.getByRole("button", { name: "Hide more for Priya Shah" }),
    );
    fireEvent.click(screen.getByText("No programme"));
  });
});
