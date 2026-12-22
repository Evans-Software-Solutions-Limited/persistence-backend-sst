import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ExpoConfig } from "expo/config";

import getConfig from "../app.config";
import appJson from "../app.json";
import easJson from "../eas.json";

const { withBuildProperties } = jest.requireActual<{
  withBuildProperties: (config: ExpoConfig, props: object) => ExpoConfig;
}>("expo-build-properties/app.plugin.js");

type Property = { type: string; key?: string; value?: string };
type Mod<T> = (config: object) => Promise<{ modResults: T }>;

function buildPropertiesOptions(): { android: Record<string, unknown> } {
  const config = getConfig({
    config: appJson.expo as unknown as ExpoConfig,
  } as Parameters<typeof getConfig>[0]);
  const entry = config.plugins!.find(
    (plugin) => Array.isArray(plugin) && plugin[0] === "expo-build-properties",
  );
  return (entry as [string, { android: Record<string, unknown> }])[1];
}

/** Every Kotlin package declared by the Together native modules. */
function togetherPackages(): string[] {
  const modules = path.resolve(__dirname, "../modules");
  const packages = readdirSync(modules).flatMap((name) => {
    const root = path.join(modules, name, "android/src/main/java");
    return (readdirSync(root, { recursive: true }) as string[])
      .filter((file) => file.endsWith(".kt"))
      .map(
        (file) =>
          /^package ([\w.]+)/m.exec(
            readFileSync(path.join(root, file), "utf8"),
          )![1],
      );
  });
  return [...new Set(packages)];
}

describe("Android release build (R8)", () => {
  let warnSpy: jest.SpyInstance;
  let projectRoot: string;
  beforeEach(() => {
    warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
    projectRoot = mkdtempSync(path.join(tmpdir(), "release-build-"));
    mkdirSync(path.join(projectRoot, "app"));
    writeFileSync(
      path.join(projectRoot, "app/proguard-rules.pro"),
      "# template\n",
    );
  });
  afterEach(() => {
    warnSpy.mockRestore();
    rmSync(projectRoot, { recursive: true });
  });

  /** Runs one of the mods Expo's own plugin registers for our app config. */
  async function runMod<T>(name: string, modResults?: T): Promise<T> {
    const config = withBuildProperties(
      { name: "app", slug: "app" },
      buildPropertiesOptions(),
    ) as ExpoConfig & { mods: { android: Record<string, Mod<T>> } };
    const result = await config.mods.android[name]({
      ...config,
      modRequest: {
        platformProjectRoot: projectRoot,
        nextMod: async (c: object) => c,
      },
      modResults,
    });
    return result.modResults;
  }

  it("writes the Gradle properties that turn on R8, resource shrinking and the SDK levels", async () => {
    const properties = await runMod<Property[]>("gradleProperties", []);
    const written = Object.fromEntries(
      properties.map(({ key, value }) => [key, value]),
    );
    expect(written).toMatchObject({
      "android.enableMinifyInReleaseBuilds": "true",
      "android.enableShrinkResourcesInReleaseBuilds": "true",
      "android.compileSdkVersion": "37",
      "android.targetSdkVersion": "36",
      "android.minSdkVersion": "28",
    });
  });

  it("appends keep rules for every library that ships none", async () => {
    await runMod("dangerous");
    const rules = readFileSync(
      path.join(projectRoot, "app/proguard-rules.pro"),
      "utf8",
    );
    expect(rules).toContain("# template");
    for (const name of [
      "com.revenuecat.purchases",
      "io.sentry",
      "dev.matinzd.healthconnect",
      "androidx.health",
      "com.google.android.gms.nearby",
      "org.bouncycastle",
      "expo.modules.notifications",
      "com.google.firebase",
    ]) {
      expect(rules).toContain(`\n-keep class ${name}.** { *; }\n`);
    }
  });

  it("lets R8 ignore only the Firebase class that messaging leaves out", async () => {
    await runMod("dangerous");
    const rules = readFileSync(
      path.join(projectRoot, "app/proguard-rules.pro"),
      "utf8",
    );
    // A wider rule would hide a Firebase class that push really needs.
    const ignored = [...rules.matchAll(/^-dontwarn (.+)$/gm)]
      .map(([, name]) => name)
      .filter((name) => /^(\*|com\.(\*|google\.(\*|firebase)))/.test(name));
    expect(ignored).toEqual(["com.google.firebase.ktx.Firebase"]);
    expect(rules).not.toMatch(/^-(dontwarn|ignorewarnings)\s*$/m);
  });

  it("keeps the package each Together native module really declares", () => {
    const rules = buildPropertiesOptions().android.extraProguardRules;
    const packages = togetherPackages();
    expect(packages).toHaveLength(3);
    for (const name of packages) {
      expect(rules).toContain(`\n-keep class ${name}.** { *; }\n`);
    }
  });
});

describe("iOS EAS image", () => {
  it("builds every iOS profile on the same pinned Xcode 27 image", () => {
    expect(easJson.build.staging.ios.image).toMatch(/-xcode-27\.\d+$/);
    expect(easJson.build.production.ios.image).toBe(
      easJson.build.staging.ios.image,
    );
  });
});
