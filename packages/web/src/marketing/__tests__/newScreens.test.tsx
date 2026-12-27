import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { renderPage } from "@/test-utils";
import Login from "@/pages/Login";
import Pricing from "@/pages/Pricing";
import Support from "@/pages/Support";
import { appStore, playStore, trainTogether } from "../config";
import { Disciplines } from "../home/Disciplines";
import { CoachWindow } from "../home/CoachWindow";
import { HeroPhone } from "../home/HeroPhone";
import { TrainTogether } from "../home/TrainTogether";
import { forgetScreens, screenLoader, type ScreenName } from "../phone/extras";
import { Phone } from "../phone/Phone";
import { SCREENS } from "../phone/screens";

type Media = {
  width: number;
  height?: number;
  reduce?: boolean;
  touch?: boolean;
};

/** Answers the page's media queries for a window like this. */
function windowIs({
  width,
  height = 900,
  reduce = false,
  touch = false,
}: Media) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.split(",").some((part) =>
      part.split(" and ").every((raw) => {
        const rule = raw.trim();
        const px = Number(/(\d+)px/.exec(rule)?.[1]);
        if (rule.startsWith("(max-width")) return width <= px;
        if (rule.startsWith("(min-width")) return width >= px;
        if (rule.startsWith("(min-height")) return height >= px;
        if (rule === "(hover: none)") return touch;
        if (rule.includes("no-preference")) return !reduce;
        if (rule.includes("reduce")) return reduce;
        return false;
      }),
    ),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

let observers: { see: () => void }[] = [];
class FakeObserver {
  private targets: Element[] = [];
  private callback: IntersectionObserverCallback;
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
    observers.push(this);
  }
  observe(element: Element) {
    this.targets.push(element);
  }
  disconnect() {
    this.targets = [];
  }
  unobserve() {}
  takeRecords() {
    return [];
  }
  see() {
    if (this.targets.length)
      this.callback(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver,
      );
  }
}
const scrollIntoView = () =>
  act(async () => {
    for (const observer of [...observers]) observer.see();
  });

const shown = () =>
  document.querySelector(".hm-hero-phone .dev")!.getAttribute("data-screen");
const wait = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const inRouter = (node: React.ReactNode) =>
  render(<MemoryRouter>{node}</MemoryRouter>);

const realLoad = screenLoader.load;
const nearbyOnSite = trainTogether.nearby;
beforeEach(() => {
  observers = [];
  forgetScreens();
  trainTogether.nearby = true;
  screenLoader.load = async () => SCREENS;
  windowIs({ width: 1440 });
});
afterEach(() => {
  screenLoader.load = realLoad;
  trainTogether.nearby = nearbyOnSite;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the hero phone", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("goes through all five screens by itself and starts again", async () => {
    render(<HeroPhone />);
    const seen = [shown()];
    await wait(2500);
    for (let i = 0; i < 5; i++) {
      await wait(5000);
      seen.push(shown());
    }
    expect(seen).toEqual(["alex", "home", "workout", "fuel", "coach", "alex"]);
  });

  it("waits while a mouse is on it, and carries on after", async () => {
    render(<HeroPhone />);
    await wait(2500);
    const phone = document.querySelector(".hm-hero-phone")!;
    fireEvent.pointerEnter(phone, { pointerType: "mouse" });
    await wait(20_000);
    expect(shown()).toBe("alex");
    fireEvent.pointerLeave(phone);
    await wait(5000);
    expect(shown()).toBe("home");
  });

  it("shows the screen someone picks, and moves on once their mouse leaves", async () => {
    render(<HeroPhone />);
    await wait(2500);
    const phone = document.querySelector(".hm-hero-phone")!;
    fireEvent.pointerEnter(phone, { pointerType: "mouse" });
    const fuel = screen.getByRole("button", { name: /^Fuel/ });
    fireEvent.click(fuel);
    expect(fuel.getAttribute("aria-pressed")).toBe("true");
    await wait(20_000);
    expect(shown()).toBe("fuel");
    fireEvent.pointerLeave(phone);
    await wait(5000);
    expect(shown()).toBe("coach");
  });

  /** Whether focus counts as the keyboard's, which jsdom can't tell. */
  const focusIs = (visible: boolean) => {
    const matches = Element.prototype.matches;
    vi.spyOn(Element.prototype, "matches").mockImplementation(function (
      this: Element,
      selector: string,
    ) {
      return selector === ":focus-visible"
        ? visible
        : matches.call(this, selector);
    });
  };

  it("stays on a second pick while the mouse is still on it", async () => {
    focusIs(false);
    render(<HeroPhone />);
    await wait(2500);
    fireEvent.pointerEnter(document.querySelector(".hm-hero-phone")!, {
      pointerType: "mouse",
    });
    for (const name of [/^Fuel/, /^Today/]) {
      const button = screen.getByRole("button", { name });
      act(() => button.focus());
      fireEvent.click(button);
    }
    await wait(20_000);
    expect(shown()).toBe("home");
  });

  it("waits while the keyboard is on it, even if a mouse passes over", async () => {
    focusIs(true);
    render(<HeroPhone />);
    await wait(2500);
    const phone = document.querySelector(".hm-hero-phone")!;
    const fuel = screen.getByRole("button", { name: /^Fuel/ });
    act(() => fuel.focus());
    fireEvent.pointerEnter(phone, { pointerType: "mouse" });
    fireEvent.pointerLeave(phone);
    await wait(20_000);
    expect(shown()).toBe("alex");
    act(() => fuel.blur());
    await wait(5000);
    expect(shown()).toBe("home");
  });

  it("stays on a screen tapped on a touchscreen laptop", async () => {
    render(<HeroPhone />);
    await wait(2500);
    const fuel = screen.getByRole("button", { name: /^Fuel/ });
    fireEvent.pointerDown(fuel, { pointerType: "touch" });
    fireEvent.pointerLeave(document.querySelector(".hm-hero-phone")!);
    fireEvent.click(fuel);
    await wait(20_000);
    expect(shown()).toBe("fuel");
  });

  it("has a button for each screen and no Pause button", () => {
    render(<HeroPhone />);
    expect(screen.getAllByRole("button")).toHaveLength(5);
    expect(screen.queryByRole("button", { name: /pause|play/i })).toBeNull();
  });

  it.each([
    ["on a phone", { width: 390 }],
    ["on a tablet held sideways", { width: 1180, touch: true }],
    ["with Reduce Motion", { width: 1440, reduce: true }],
  ])("never moves by itself %s, but can be changed", async (_, media) => {
    windowIs(media);
    render(<HeroPhone />);
    await wait(60_000);
    expect(shown()).toBe("alex");
    fireEvent.click(screen.getByRole("button", { name: /^Coach/ }));
    expect(shown()).toBe("coach");
  });

  it("doesn't move on to a screen that couldn't be fetched", async () => {
    screenLoader.load = () => Promise.reject(new Error("offline"));
    render(<HeroPhone />);
    await wait(20_000);
    expect(shown()).toBe("alex");
  });
});

describe("Train Together", () => {
  const phones = () =>
    [...document.querySelectorAll(".hm-four .dev[data-screen]")].map((phone) =>
      phone.getAttribute("data-screen"),
    );

  it("plays the session filling up once it is seen, then stops", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    inRouter(<TrainTogether />);
    await wait(10_000);
    expect(phones()).toEqual(["invite"]);
    expect(screen.getAllByText("Not joined yet")).toHaveLength(3);
    await scrollIntoView();
    await wait(1800);
    expect(phones()).toEqual(["alexTwo", "joTwo"]);
    await wait(1800);
    expect(phones()).toEqual(["alex", "jo", "sam", "jade"]);
    await wait(60_000);
    expect(phones()).toHaveLength(4);
    expect(screen.queryByText("Not joined yet")).toBeNull();
  });

  it("shows everyone straight away with Reduce Motion", () => {
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    windowIs({ width: 1440, reduce: true });
    inRouter(<TrainTogether />);
    expect(phones()).toEqual(["alex", "jo", "sam", "jade"]);
  });

  it("says nothing about Nearby when its switch is off", async () => {
    const { unmount } = inRouter(<TrainTogether />);
    expect(screen.getByText("Three ways")).toBeTruthy();
    expect(await screen.findByText("Join a session")).toBeTruthy();
    unmount();

    trainTogether.nearby = false;
    const { container } = inRouter(<TrainTogether />);
    expect(screen.getByText("Two ways")).toBeTruthy();
    await screen.findByText("How you connect");
    expect(screen.queryByText("Who can join")).toBeNull();
    expect(container.textContent).not.toMatch(
      /nearby|no internet|without a signal/i,
    );
  });
});

describe("Three disciplines", () => {
  it("changes phones as you scroll on a large screen", async () => {
    render(<Disciplines />);
    const section = document.querySelector<HTMLElement>("#pillars")!;
    const scrolledTo = async (share: number) => {
      section.getBoundingClientRect = () =>
        ({
          top: -share * (3000 - window.innerHeight),
          height: 3000,
        }) as DOMRect;
      await act(async () => {
        fireEvent.scroll(window);
      });
      return section.querySelector(".dev.front")!.getAttribute("data-screen");
    };
    expect(await scrolledTo(0)).toBe("workout");
    expect(await scrolledTo(0.5)).toBe("fuel");
    expect(await scrolledTo(1)).toBe("history");
  });

  it.each([
    ["a phone", { width: 390 }],
    ["a short window", { width: 1440, height: 600 }],
    ["Reduce Motion", { width: 1440, reduce: true }],
  ])("lays all three out for %s", (_, media) => {
    windowIs(media);
    render(<Disciplines />);
    expect(document.querySelector(".holds")).toBeNull();
    expect(screen.getAllByRole("img")).toHaveLength(3);
  });
});

describe("a phone", () => {
  it("fetches the other screens only when it comes near", async () => {
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    const load = vi.fn(async () => SCREENS);
    screenLoader.load = load;
    render(<Phone screen="fuel" />);
    expect(load).not.toHaveBeenCalled();
    expect(screen.queryByText("Breakfast")).toBeNull();
    await scrollIntoView();
    expect(load).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Breakfast")).toBeTruthy();
  });

  it("asks again when an earlier fetch failed", async () => {
    screenLoader.load = () => Promise.reject(new Error("offline"));
    const { unmount } = render(<Phone screen="fuel" />);
    await act(async () => {});
    expect(screen.queryByText("Breakfast")).toBeNull();
    unmount();
    screenLoader.load = async () => SCREENS;
    render(<Phone screen="fuel" />);
    expect(await screen.findByText("Breakfast")).toBeTruthy();
  });

  it("draws every screen, with no text left untranslated", async () => {
    const names: ScreenName[] = [
      "workout",
      "alex",
      "jo",
      "sam",
      "jade",
      "alexTwo",
      "joTwo",
      "onePhone",
      ...(Object.keys(SCREENS).filter(
        (name) => name !== "CoachWebsite",
      ) as ScreenName[]),
    ];
    const { container } = render(
      <>
        {names.map((name) => (
          <Phone key={name} screen={name} />
        ))}
        <CoachWindow />
      </>,
    );
    await waitFor(() =>
      expect(container.querySelector(".dw-main")).not.toBeNull(),
    );
    for (const picture of container.querySelectorAll("[role='img']"))
      expect(picture.textContent!.length).toBeGreaterThan(60);
    expect(container.innerHTML).not.toMatch(/marketing:|\{\{|NaN|undefined/);
  });

  it("shows numbers that add up", async () => {
    const { container } = render(
      <>
        <Phone screen="mealprint" />
        <Phone screen="fuel" />
      </>,
    );
    await waitFor(() => expect(container.textContent).toContain("2,364"));
    for (const meal of [548, 410, 612, 580, 214])
      expect(container.textContent).toContain(String(meal));
    expect(548 + 410 + 612 + 580 + 214).toBe(2364);
    expect(container.textContent).toContain("1,640");
    expect(container.textContent).toContain("760");
  });
});

describe("the other pages", () => {
  it("lists one plan at a time on a phone, and the whole table otherwise", () => {
    windowIs({ width: 390 });
    const { unmount } = renderPage(<Pricing />);
    const picker = screen.getByRole("group", { name: /The whole ladder/ });
    expect(document.querySelector("table")).toBeNull();
    const row = (name: string) =>
      screen.getByText(name, { selector: "dt" }).parentElement!;
    fireEvent.click(within(picker).getByRole("button", { name: "Free" }));
    expect(row("Train Together").textContent).toContain("Not included");
    fireEvent.click(within(picker).getByRole("button", { name: "Premium" }));
    expect(row("Train Together").textContent).not.toContain("Not included");
    fireEvent.click(within(picker).getByRole("button", { name: "Coach Pro" }));
    expect(row("Client capacity").textContent).toContain("30");
    unmount();

    windowIs({ width: 1440 });
    renderPage(<Pricing />);
    expect(screen.getByRole("table")).toBeTruthy();
  });

  it("sends coaches to the coach website and everyone else to the app", () => {
    renderPage(<Login />);
    const main = within(document.querySelector<HTMLElement>(".signin")!);
    expect(
      main.getByRole("link", { name: /Coach sign in/ }).getAttribute("href"),
    ).toBe("/coach/login");
    expect(
      main.getByRole("link", { name: "Get the app" }).getAttribute("href"),
    ).toContain("#download");
  });

  it.each([
    [true, true, /on iPhone and Android/],
    [true, false, /live in the app\.$/],
    [false, false, /once it's live/],
  ])("sign in stays true with iPhone %s and Android %s", (ios, play, text) => {
    const before = [appStore.available, playStore.available] as const;
    appStore.available = ios;
    playStore.available = play;
    try {
      renderPage(<Login />);
      expect(
        document.querySelector(".signin-ways p")!.textContent!.trim(),
      ).toMatch(text);
    } finally {
      [appStore.available, playStore.available] = before;
    }
  });

  it("answers what partners can see, including your last numbers", () => {
    renderPage(<Support />);
    const answer = screen.getByText(
      "What can my training partners see?",
    ).parentElement!;
    expect(answer.textContent).toMatch(/last numbers/);
    expect(answer.textContent).toMatch(/turn off/);
  });
});
