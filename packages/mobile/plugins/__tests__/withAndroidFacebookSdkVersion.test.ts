import { readFileSync } from "node:fs";
import path from "node:path";

import appJson from "../../app.json";

const withAndroidFacebookSdkVersion = require("../withAndroidFacebookSdkVersion");

const LINE = 'ext.facebookSdkVersion = "18.3.0"';
const TOP = "buildscript {\n}\n\n";
const PLUGINS =
  'apply plugin: "expo-root-project"\napply plugin: "com.facebook.react.rootproject"\n';
const TEMPLATE = TOP + PLUGINS;

async function run(contents: string, language = "groovy"): Promise<string> {
  const config = withAndroidFacebookSdkVersion({ name: "app", slug: "app" });
  const result = await config.mods.android.projectBuildGradle({
    ...config,
    modRequest: { nextMod: async (c: object) => c },
    modResults: { language, contents },
  });
  return result.modResults.contents;
}

describe("withAndroidFacebookSdkVersion", () => {
  it("names one exact version in the root build.gradle, before any plugin runs", async () => {
    expect(await run(TEMPLATE)).toBe(`${TOP}${LINE}\n\n${PLUGINS}`);
  });

  it("adds the line only once", async () => {
    const once = await run(TEMPLATE);
    expect(await run(once)).toBe(once);
  });

  it("stops the build on a build.gradle it cannot edit", async () => {
    await expect(run(TEMPLATE, "kt")).rejects.toThrow("unexpected");
    await expect(run(TOP)).rejects.toThrow("unexpected");
  });

  it("is registered in app.json", () => {
    expect(appJson.expo.plugins).toContain(
      "./plugins/withAndroidFacebookSdkVersion",
    );
  });

  it("stays in the range the installed library asks for, under the name it reads", () => {
    const gradle = readFileSync(
      path.join(
        path.dirname(require.resolve("react-native-fbsdk-next/package.json")),
        "android/build.gradle",
      ),
      "utf8",
    );
    const range = /safeExtGet\('facebookSdkVersion', '(\d+)\.\+'\)/.exec(
      gradle,
    );
    expect(range).not.toBeNull();
    expect(withAndroidFacebookSdkVersion.FACEBOOK_SDK_VERSION).toMatch(
      new RegExp(`^${range![1]}\\.\\d+\\.\\d+$`),
    );
  });
});
