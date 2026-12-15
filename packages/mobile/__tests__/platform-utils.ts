import { Platform } from "react-native";

/**
 * Run `fn` as if on the given OS / OS version. Patches the real Platform
 * module (the one `import { Platform } from "react-native"` reads) and puts
 * it back afterwards. iOS's `Version` is a getter over native constants
 * (undefined under jest), so it is redefined rather than assigned.
 */
export function withPlatform<T>(
  platform: { OS?: "ios" | "android"; Version?: string | number },
  fn: () => T,
): T {
  const PlatformModule = Platform;
  const originalOS = PlatformModule.OS;
  const originalVersion = Object.getOwnPropertyDescriptor(
    PlatformModule,
    "Version",
  );
  if (platform.OS) (PlatformModule as { OS: string }).OS = platform.OS;
  if (platform.Version !== undefined) {
    Object.defineProperty(PlatformModule, "Version", {
      configurable: true,
      get: () => platform.Version,
    });
  }
  try {
    return fn();
  } finally {
    (PlatformModule as { OS: string }).OS = originalOS;
    if (originalVersion) {
      Object.defineProperty(PlatformModule, "Version", originalVersion);
    }
  }
}
