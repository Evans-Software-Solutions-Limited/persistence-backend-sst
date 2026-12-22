/* eslint-disable @typescript-eslint/no-require-imports -- Native imports remain lazy for platform-specific composition. */
import type { TogetherProvisioningPort } from "@/domain/ports/togetherProvisioning.port";
import type { TogetherLobbyPort } from "@/domain/ports/togetherLobby.port";
import type { TogetherRecoveryApi } from "@/domain/ports/togetherOfflineApi.port";
import type { TogetherSocialApi } from "@/domain/ports/togetherSocial.port";
import type { TogetherLobbyControllerOptions } from "./lobbyController";
import type { Exercise } from "@/domain/models/exercise";
import { IPHONE_HOST_ADVERTISES_GOOGLE_NEARBY } from "@/domain/models/togetherNearby";
import { ownCustomExercises } from "./ownCustomExercises";

/** Explicit composition: the app-wide update gate owns native binary compatibility. */
export function createTogetherLobby(
  provisioning: TogetherProvisioningPort | undefined,
  environment: string,
  enabled = false,
  recovery?: TogetherRecoveryApi,
  /**
   * `Platform.OS`. Every phone's Nearby runs the LAN module and Google Nearby
   * together, so iPhones and Android phones find each other; iOS prefers the
   * LAN module's peer-to-peer Wi-Fi (PER-64), Android prefers Nearby.
   */
  platform?: string,
  /** The cached exercise library; a host shares its own custom ones (PER-60). */
  exercises?: () => readonly Exercise[],
  /** Accepted training partners, so search can find a Training partners host. */
  social?: Pick<TogetherSocialApi, "friends">,
): TogetherLobbyPort | undefined {
  if (!enabled || !provisioning) return undefined;
  try {
    (
      require("./security/cryptoBackend") as typeof import("./security/cryptoBackend")
    ).installNativeTogetherCrypto();
    const { togetherLan } =
      require("../../../modules/together-lan") as typeof import("../../../modules/together-lan");
    const { togetherNearby } =
      require("../../../modules/together-nearby") as typeof import("../../../modules/together-nearby");
    const { getRandomBytes, randomUUID } =
      require("expo-crypto") as typeof import("expo-crypto");
    const { openDatabaseSync } =
      require("expo-sqlite") as typeof import("expo-sqlite");
    const { requestHash } =
      require("./security/identity") as typeof import("./security/identity");
    const { TogetherLobbyController } =
      require("./lobbyController") as typeof import("./lobbyController");
    const { acceptedFriendIds } =
      require("./lobbyDiscovery") as typeof import("./lobbyDiscovery");
    const { withNativeDiagnostics } =
      require("./nativeDiagnostics") as typeof import("./nativeDiagnostics");
    const { TogetherSdkErrorLog } =
      require("./sdkErrors") as typeof import("./sdkErrors");
    const { togetherLog } =
      require("@/diagnostics/together/togetherLog") as typeof import("@/diagnostics/together/togetherLog");
    // Error reporting is optional: a reporter that cannot load never takes
    // Together down with it.
    let report: TogetherLobbyControllerOptions["report"];
    try {
      report = (
        require("@/diagnostics/together/togetherReport") as typeof import("@/diagnostics/together/togetherReport")
      ).reportTogetherFailure;
    } catch {
      report = undefined;
    }
    const sdkErrors = new TogetherSdkErrorLog();
    const db = openDatabaseSync(
      `together-lobby-${requestHash(environment)}.db`,
    );
    try {
      const lan =
        togetherLan &&
        withNativeDiagnostics(togetherLan, togetherLog, "lan", Date.now, (e) =>
          sdkErrors.observe("lan", e),
        );
      let nearby =
        togetherNearby &&
        withNativeDiagnostics(
          togetherNearby,
          togetherLog,
          "nearby",
          Date.now,
          (e) => sdkErrors.observe("nearby", e),
        );
      let prompt:
        | ReturnType<
            typeof import("./nearbyPermissions").nearbyPermissionPrompt
          >
        | undefined;
      if (nearby && platform === "android") {
        const { nearbyPermissionPrompt, requestNearbyPermissions } =
          require("./nearbyPermissions") as typeof import("./nearbyPermissions");
        prompt = nearbyPermissionPrompt(() => requestNearbyPermissions());
        nearby = prompt.googleOnly(nearby);
      }
      // One "Nearby" for every phone: both transports advertise and search,
      // so an iPhone and an Android phone find each other on whichever they
      // share. Before this, iOS ran LAN only and Android Nearby only.
      if (nearby && lan) {
        const { dualTransport } =
          require("./dualTransport") as typeof import("./dualTransport");
        const named = {
          lan: { name: "lan", native: lan },
          nearby: {
            name: "nearby",
            native: nearby,
            advertise:
              platform !== "ios" || IPHONE_HOST_ADVERTISES_GOOGLE_NEARBY,
          },
        };
        nearby =
          platform === "ios"
            ? dualTransport(named.lan, named.nearby)
            : dualTransport(named.nearby, named.lan);
      }
      // Around both transports, so neither is on the air while Android asks.
      if (prompt && nearby) nearby = prompt.before(nearby);
      const controller = new TogetherLobbyController({
        enabled: true,
        provisioning,
        native: lan,
        nearby,
        database: db,
        diagnostics: togetherLog,
        report,
        sdkErrors,
        randomBytes: getRandomBytes,
        randomUUID,
        recovery,
        customExercises: exercises
          ? (ownerId, ids) => ownCustomExercises(exercises(), ownerId, ids)
          : undefined,
        ...(social
          ? {
              friendIds: (account: string) =>
                acceptedFriendIds(social, account),
            }
          : {}),
      });
      const dispose = controller.dispose.bind(controller);
      let disposed = false;
      controller.dispose = async () => {
        if (disposed) return;
        disposed = true;
        try {
          await dispose();
        } finally {
          db.closeSync();
        }
      };
      return controller;
    } catch (error) {
      db.closeSync();
      throw error;
    }
  } catch {
    return undefined;
  }
}
