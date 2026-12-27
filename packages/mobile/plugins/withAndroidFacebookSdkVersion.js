const { withProjectBuildGradle } = require("@expo/config-plugins");

/**
 * react-native-fbsdk-next asks Gradle for "any 18.x" of Facebook's Android SDK.
 * A range makes every build ask Maven Central for the version list, and two
 * production builds failed when that request was refused (HTTP 429) while every
 * exact version resolved. The library reads `facebookSdkVersion` from the root project first, so
 * naming the version removes that lookup and makes builds repeatable.
 *
 * Keep this inside the range the installed library asks for (tested).
 */
const FACEBOOK_SDK_VERSION = "18.3.0";
const LINE = `ext.facebookSdkVersion = "${FACEBOOK_SDK_VERSION}"`;

module.exports = function withAndroidFacebookSdkVersion(config) {
  return withProjectBuildGradle(config, (gradleConfig) => {
    const { modResults } = gradleConfig;
    if (modResults.contents.includes(LINE)) return gradleConfig;
    // Before the root plugins: applying React Native's one configures other
    // projects straight away, and they must already see the version.
    const firstPlugin = /^apply plugin:/m;
    if (
      modResults.language !== "groovy" ||
      !firstPlugin.test(modResults.contents)
    ) {
      throw new Error(
        "withAndroidFacebookSdkVersion: unexpected root build.gradle.",
      );
    }
    modResults.contents = modResults.contents.replace(
      firstPlugin,
      `${LINE}\n\n$&`,
    );
    return gradleConfig;
  });
};
module.exports.FACEBOOK_SDK_VERSION = FACEBOOK_SDK_VERSION;
