// Bundles the app's real screens for Chrome: esbuild, react-native-web, and
// the small stand-ins in ./stubs for native parts. No Metro, no simulator.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const HERE = import.meta.dirname;
export const REPO = path.join(HERE, "../../../..");
const require = createRequire(import.meta.url);
const stub = (name) => ({ path: path.join(HERE, "stubs", name) });

/** Packages that run in a browser as they are. */
const REAL =
  /^(react|react-dom|react-native|react-native-web|react-native-svg|react-native-safe-area-context|zustand|@tamagui|@persistence|@sinclair|react-hook-form|@hookform|tamagui)(\/|$)/;
const NATIVE =
  /^(expo|react-native-|@react-native|@sentry|@shopify|@supabase|lottie|@expo)/;

function esbuild() {
  const store = path.join(REPO, "node_modules/.bun");
  const found = readdirSync(store)
    .filter((name) => name.startsWith("esbuild@"))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .at(-1);
  if (!found) throw new Error("esbuild isn't installed: run bun install");
  return require(path.join(store, found, "node_modules/esbuild"));
}

/** @param root the checkout to take the app from @param out the file to write */
export async function bundle(root, out, { minify = false } = {}) {
  const mobile = path.join(root, "packages/mobile");
  const web = path.join(REPO, "packages/web/node_modules");
  const plugin = {
    name: "app-in-chrome",
    setup(build) {
      const on = (filter, result) =>
        build.onResolve({ filter }, (args) => result(args));
      const inMobile = (sub, kind) =>
        build.resolve(`./${sub}`, { resolveDir: mobile, kind });

      on(/^@\//, (a) => inMobile(`src/${a.path.slice(2)}`, a.kind));
      // The base checkout's own copy, not the one node_modules links to.
      on(/^@persistence\//, (a) => {
        const [, name, ...sub] = a.path.split("/");
        const dir = path.join(root, "packages", name);
        const { exports: map = {}, main } = JSON.parse(
          readFileSync(path.join(dir, "package.json"), "utf8"),
        );
        const key = sub.length ? `./${sub.join("/")}` : ".";
        const entry = map[key] ?? main;
        return {
          path: path.join(
            dir,
            typeof entry === "string" ? entry : (entry.import ?? entry.default),
          ),
        };
      });
      on(/async-storage/, () => stub("async-storage.js"));
      on(/^react-native-reanimated$/, () => stub("reanimated.jsx"));
      on(/^@expo\/vector-icons/, () => stub("icons.jsx"));
      on(/^react-native-reanimated-carousel$/, () => stub("carousel.jsx"));
      on(
        /^@gorhom|^moti|^react-native-(reanimated|gesture|worklets|keyboard)/,
        () => stub("any.js"),
      );
      on(/fabric\//, (a) =>
        a.importer.includes("react-native-svg") ? stub("any.js") : undefined,
      );
      on(/context\.mjs/, (a) =>
        a.importer.includes("lucide") ? stub("lucide.js") : undefined,
      );
      on(/assets-registry/, () => stub("any.js"));
      on(/^@shopify\/flash-list$/, () => stub("flash-list.jsx"));
      on(/^expo-router/, () => stub("router.js"));
      on(/^expo-image$/, () => stub("image.jsx"));
      on(/^expo-linear-gradient$/, () => stub("linear-gradient.jsx"));
      on(/foundation\/TextInput$|^\.\/TextInput$/, () => stub("input.js"));
      on(/BottomSheet$/, () => stub("sheet.jsx"));
      on(/(KeyboardAwareScroll|KeyboardAvoider)$/, () => stub("keyboard.jsx"));
      on(/^react-native$/, () => ({
        path: require
          .resolve("react-native-web", { paths: [mobile] })
          .replace("/dist/cjs/", "/dist/"),
      }));
      // react-dom is the website's, so React has to be too.
      on(/^(react|react-dom)(\/|$)/, (a) => ({
        path: require.resolve(a.path, {
          paths: [path.join(web, "react-dom"), web],
        }),
      }));
      on(/^react-native-svg$/, () => ({
        path: path.join(
          mobile,
          "node_modules/react-native-svg/lib/module/ReactNativeSVG.web.js",
        ),
      }));
      on(/^[^./]/, (a) => {
        if (a.pluginData === "asked") return undefined;
        if (REAL.test(a.path))
          return a.resolveDir.startsWith(HERE)
            ? build.resolve(a.path, {
                resolveDir: mobile,
                kind: a.kind,
                pluginData: "asked",
              })
            : undefined;
        return !a.importer.includes("node_modules") && NATIVE.test(a.path)
          ? stub("any.js")
          : undefined;
      });
    },
  };
  await esbuild().build({
    entryPoints: [path.join(HERE, "entry.tsx")],
    bundle: true,
    outfile: out,
    plugins: [plugin],
    platform: "browser",
    jsx: "automatic",
    minify,
    resolveExtensions: [
      ".web.tsx",
      ".web.ts",
      ".web.js",
      ".tsx",
      ".ts",
      ".jsx",
      ".js",
      ".json",
    ],
    mainFields: ["browser", "module", "main"],
    loader: {
      ".js": "jsx",
      ".png": "dataurl",
      ".jpg": "dataurl",
      ".ttf": "dataurl",
    },
    define: {
      "process.env.NODE_ENV": minify ? '"production"' : '"development"',
      __DEV__: String(!minify),
      global: "window",
      "process.env.TAMAGUI_TARGET": '"web"',
      "process.env": "{}",
    },
    logLevel: "error",
    logLimit: 12,
  });
  // The native stand-in answers every import, so it must skip the wrapper.
  const js = readFileSync(out, "utf8");
  writeFileSync(
    out,
    js.replace(
      /var (__toESM|\w+) ?= ?\((\w+), ?(\w+), ?(\w+)\) ?=> ?\((?=\4 ?= ?\2 ?!= ?null)/,
      "var $1=($2,$3,$4)=>$2&&$2.__any===1?$2:(",
    ),
  );
}

/** The page: the bundle, the app's fonts, a fixed clock. */
export function page(js) {
  const fonts = path.join(
    REPO,
    "packages/mobile/node_modules/@expo-google-fonts",
  );
  const faces = [
    [
      "geist",
      "Geist",
      [
        "400Regular",
        "500Medium",
        "600SemiBold",
        "700Bold",
        "800ExtraBold",
        "900Black",
      ],
    ],
    [
      "geist-mono",
      "GeistMono",
      ["400Regular", "500Medium", "600SemiBold", "700Bold"],
    ],
  ].flatMap(([dir, file, weights]) =>
    weights.flatMap((weight) => {
      const ttf = path.join(fonts, dir, weight, `${file}_${weight}.ttf`);
      if (!existsSync(ttf)) return [];
      const src = `src:url("file://${encodeURI(ttf)}")`;
      const family = file === "Geist" ? "Geist" : "Geist Mono";
      return [
        `@font-face{font-family:${file}_${weight};${src}}`,
        `@font-face{font-family:"${family}";font-weight:${weight.slice(0, 3)};${src}}`,
      ];
    }),
  );
  return `<!doctype html><meta charset="utf-8"><style>html,body,#root{margin:0;height:100%;font-family:Geist,system-ui,sans-serif}:where(#root *){position:relative}button{text-align:left}*{animation:none!important;transition:none!important;caret-color:transparent!important}${faces.join("")}</style><div id="root"></div><script>
window.process={env:{}};
// React's render timings copy every prop, which some of the stand-ins can't be.
console.timeStamp=undefined;
const At=Date,NOW=new At(2026,11,16,9,0,0).getTime();
window.Date=class extends At{constructor(...a){a.length?super(...a):super(NOW)}static now(){return NOW}};
</script><script src="${path.basename(js)}"></script>`;
}
