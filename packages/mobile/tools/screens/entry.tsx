import "@persistence/i18n/mobile";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { TamaguiProvider, Theme } from "@tamagui/core";
import { type ComponentType, Fragment, type ReactNode } from "react";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
// @ts-expect-error -- the website's copy: the app doesn't install react-dom.
import { createRoot } from "react-dom/client";

import config from "@/../tamagui.config";
import * as theme from "@/ui/theme";
import { ScreenGlow } from "@/ui/components/foundation/ScreenGlow";
import { scenes } from "./scenes";

type Mode = "dark" | "light";

const query = new URLSearchParams(location.search);
const mode = (query.get("mode") ?? "dark") as Mode;
const scene = scenes[query.get("scene") ?? ""];

/** A base from before light mode has no `ColourMode`: it is always dark. */
const ColourMode: ComponentType<{ mode: Mode; children: ReactNode }> =
  (theme as Partial<typeof theme>).ColourMode ??
  (({ children }) => <Fragment>{children}</Fragment>);

const metrics = {
  frame: { x: 0, y: 0, width: 402, height: 874 },
  insets: { top: 54, left: 0, right: 0, bottom: 34 },
};

function App() {
  return (
    <SafeAreaProvider initialMetrics={metrics}>
      <TamaguiProvider config={config} defaultTheme={mode}>
        <Theme name={mode}>
          <ColourMode mode={mode}>
            <View style={{ height: innerHeight, backgroundColor: page() }}>
              {scene ? (
                <>
                  <ScreenGlow tone={scene.coach ? "coach" : "athlete"} />
                  {scene.render()}
                </>
              ) : null}
            </View>
          </ColourMode>
        </Theme>
      </TamaguiProvider>
    </SafeAreaProvider>
  );
}

const page = () => (mode === "light" ? "#F4F5F9" : "#0A0B12");

/** Every colour on the page, element by element. */
function colours() {
  const PROPS = [
    "color",
    "backgroundColor",
    "backgroundImage",
    "borderTopColor",
    "borderRightColor",
    "borderBottomColor",
    "borderLeftColor",
    "boxShadow",
    "textShadow",
    "fill",
    "stroke",
    "stopColor",
    "stopOpacity",
    "fillOpacity",
    "strokeOpacity",
    "opacity",
  ] as const;
  return [...document.querySelectorAll("#root *")].flatMap((el) => {
    const style = getComputedStyle(el);
    // Theme wrappers: they draw nothing, and one more or fewer isn't a change.
    if (style.display === "contents") return [];
    const svg = el instanceof SVGElement;
    const field = el.tagName === "INPUT" || el.tagName === "TEXTAREA";
    const parent = el.closest("[data-testid]")?.getAttribute("data-testid");
    const text = [...el.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent)
      .join("");
    const found: Record<string, string> = {};
    for (const p of PROPS) {
      const side = /^border(\w+)Color$/.exec(p)?.[1];
      // A border nobody sees still computes to the text colour.
      if (
        side &&
        style.getPropertyValue(`border-${side}-width`.toLowerCase()) === "0px"
      )
        continue;
      if (/^(fill|stroke|stop)/.test(p) && !svg) continue;
      if (p === "color" && !svg && !field && text === "") continue;
      found[p] = style[p];
    }
    if (field) found.placeholder = getComputedStyle(el, "::placeholder").color;
    return [{ tag: el.tagName, in: parent ?? "", text, svg, colours: found }];
  });
}

const FILLS = /^(primary|accentTrainer|gold|ember|success|warning|error|info)$/;
/** A fill's pressed shade in light is dark's fill, and nothing draws it. */
const PRESSED = /^(primary7|accentTrainer7|primaryDark)$/;

/**
 * As the browser writes them: dark values that light never uses, and the fills
 * of either mode, which are too bright on white for words or lines. Dark's
 * page is also light's ink, so it's wrong only behind or around something.
 */
function wrongInLight() {
  const both = theme as Partial<typeof theme>;
  const values = (t: object = {}) => {
    const probe = document.createElement("i");
    return Object.entries(t).map(([name, value]: [string, string]) => {
      probe.style.color = "";
      probe.style.color = value;
      document.body.append(probe);
      const seen = getComputedStyle(probe).color;
      probe.remove();
      return [name, seen] as const;
    });
  };
  const darks = values(both.darkTheme);
  const lights = values(both.lightTheme);
  // Nothing at all, and what an unset svg fill reads as, aren't leftovers.
  const light = new Set([
    ...lights.filter(([name]) => !PRESSED.test(name)).map(([, seen]) => seen),
    "rgba(0, 0, 0, 0)",
    "rgb(0, 0, 0)",
  ]);
  return {
    page: darks.find(([name]) => name === "bg")?.[1],
    anywhere: darks.map(([, seen]) => seen).filter((seen) => !light.has(seen)),
    inked: [...darks, ...lights]
      .filter(([name]) => FILLS.test(name))
      .map(([, seen]) => seen),
  };
}

async function start() {
  if (query.has("de")) {
    await loadLanguage("de");
    setCurrentLanguage("de");
  }
  createRoot(document.getElementById("root")!).render(<App />);
  await document.fonts.ready;
  await new Promise((done) => setTimeout(done, 350));
  for (const id of query.get("press")?.split(",") ?? []) {
    document.querySelector<HTMLElement>(`[data-testid="${id}"]`)?.click();
    await new Promise((done) => setTimeout(done, 150));
  }
  await document.fonts.ready;
  Object.assign(window, {
    __colours: colours,
    __wrongInLight: wrongInLight(),
    __scenes: Object.keys(scenes),
    __ready: scene != null,
  });
}
void start();
