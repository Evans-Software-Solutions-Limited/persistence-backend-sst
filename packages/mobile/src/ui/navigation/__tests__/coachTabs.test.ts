import {
  IconBook,
  IconInbox,
  IconMessage,
  IconUser,
  IconUsers,
} from "@/ui/components/icons";
import {
  COACH_TAB_HREFS,
  COACH_TABS,
  coachTabBarHeight,
  coachTabsWithUnread,
  isCoachTabId,
  showsCoachTabBar,
} from "../coachTabs";

describe("COACH_TABS (PER-185, canvas C2b)", () => {
  it("is Today · Clients · Library · Messages · You", () => {
    expect(COACH_TABS.map((t) => [t.id, t.label])).toEqual([
      ["index", "Today"],
      ["clients", "Clients"],
      ["library", "Library"],
      ["messages", "Messages"],
      ["you", "You"],
    ]);
  });

  it("draws an inbox tray, people, an open book, a bubble and a person", () => {
    expect(COACH_TABS.map((t) => t.icon)).toEqual([
      IconInbox,
      IconUsers,
      IconBook,
      IconMessage,
      IconUser,
    ]);
  });

  it("has a route for every tab", () => {
    for (const tab of COACH_TABS) {
      expect(isCoachTabId(tab.id)).toBe(true);
      expect(COACH_TAB_HREFS[tab.id as keyof typeof COACH_TAB_HREFS]).toMatch(
        /^\/\(app\)\/\(tabs\)/,
      );
    }
    expect(COACH_TAB_HREFS.index).toBe("/(app)/(tabs)");
    expect(COACH_TAB_HREFS.library).toBe("/(app)/(tabs)/library");
  });
});

describe("coachTabsWithUnread", () => {
  it("leaves the tabs alone with nothing unread", () => {
    expect(coachTabsWithUnread(0)).toBe(COACH_TABS);
    expect(coachTabsWithUnread(-1)).toBe(COACH_TABS);
  });

  it("badges Messages with the unread thread count, and nothing else", () => {
    const tabs = coachTabsWithUnread(2);
    expect(tabs.find((t) => t.id === "messages")?.badge).toBe("2");
    expect(tabs.filter((t) => t.badge !== undefined)).toHaveLength(1);
  });
});

describe("isCoachTabId", () => {
  it("rejects ids that aren't coach tabs", () => {
    expect(isCoachTabId("train")).toBe(false);
    expect(isCoachTabId("toString")).toBe(false);
  });
});

describe("coachTabBarHeight", () => {
  it("is the 60pt bar, the bottom inset and the 8pt float gap", () => {
    expect(coachTabBarHeight(34)).toBe(102);
    expect(coachTabBarHeight(0)).toBe(68);
  });
});

describe("showsCoachTabBar (C3b, C3.xb; not C3.4c, C3.6b)", () => {
  it("is true on the client screen", () => {
    expect(showsCoachTabBar(["(app)", "clients", "[id]"])).toBe(true);
  });

  it.each([
    ["a client sub-screen", ["(app)", "clients", "[id]", "habits"]],
    ["photo compare", ["(app)", "clients", "[id]", "photos-compare"]],
    ["a tab", ["(app)", "(tabs)", "clients"]],
    ["another detail route", ["(app)", "workouts", "[id]"]],
    ["outside the app group", ["(auth)", "clients", "[id]"]],
  ])("is false on %s", (_label, segments) => {
    expect(showsCoachTabBar(segments)).toBe(false);
  });
});
