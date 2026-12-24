import { ScreenShell } from "@/ui/components/ScreenShell";
import { Text, View } from "@tamagui/core";
import type { ReactNode } from "react";
import { ScrollView } from "react-native";

import { Btn, Card } from "@/ui/components/foundation";
import { toneHex } from "@/ui/components/foundation/tones";
import {
  IconBolt,
  IconHealth,
  IconHeart,
  IconMoon,
  IconTrending,
  IconUser,
  iconDefaults,
} from "@/ui/components/icons";
import type { HealthPermissionStatus } from "@/domain/ports/health.port";
import { useT } from "@/ui/hooks/useT";
import { currentLanguage, formatNumber, t } from "@persistence/i18n";

/**
 * <HealthSettingsPresenter> — Apple Health connect / status screen reached
 * from the ProfileDrawer "Health & integrations" row.
 *
 * Ports the legacy permission flow (persistence-mobile/app/health-permissions
 * + components/health/IOSHealthPermissionsContent) onto the V2 design system:
 * a hero card + "Connect Apple Health" CTA when not connected, and a connected
 * card + per-metric grant list + troubleshooting steps once granted. The
 * native HealthKit permission sheet is triggered by the container's
 * `onConnect` → `useHealthData().requestPermissions()`.
 *
 * Spec: specs/07-health-integration/requirements.md STORY-001/003/005
 *       design.md § M1 scope (UI tiles · platform adapter matrix)
 */

export type HealthSettingsPresenterProps = {
  provider: "apple_health" | "health_connect";
  /** HealthKit / Health Connect reachable on this build (false on simulator
   *  and Android M1). */
  isAvailable: boolean;
  permissionStatus: HealthPermissionStatus;
  /** A read is in flight (initial load or post-grant). */
  isReading: boolean;
  /** A permission request is in flight (button → native sheet). */
  isRequesting: boolean;
  /** Today's step count once granted, or null. Mirrors the MOVE ring. */
  stepsToday: number | null;
  /** Latest heart-rate sample in beats per minute, or null. */
  heartRateLatest: number | null;
  onBack: () => void;
  onConnect: () => void;
  onInstallProvider: () => void;
  testID?: string;
};

type MetricRow = {
  key: keyof HealthPermissionStatus;
  label: string;
  icon: ReactNode;
};

const METRICS: readonly MetricRow[] = [
  {
    key: "steps",
    get label() {
      return t("account:health.steps");
    },
    icon: <IconTrending {...iconDefaults({ size: 16 })} />,
  },
  {
    key: "calories",
    get label() {
      return t("account:health.energy");
    },
    icon: <IconBolt {...iconDefaults({ size: 16 })} />,
  },
  {
    key: "bodyWeight",
    get label() {
      return t("account:health.weight");
    },
    icon: <IconUser {...iconDefaults({ size: 16 })} />,
  },
  {
    key: "heartRate",
    get label() {
      return t("account:health.heartRate");
    },
    icon: <IconHeart {...iconDefaults({ size: 16 })} />,
  },
  {
    key: "sleep",
    get label() {
      return t("account:health.sleep");
    },
    icon: <IconMoon {...iconDefaults({ size: 16 })} />,
  },
];

const APPLE_TROUBLESHOOTING = [
  "account:health.appleStep.open",
  "account:health.appleStep.apps",
  "account:health.appleStep.choose",
  "account:health.turnOn",
] as const;

const HEALTH_CONNECT_TROUBLESHOOTING = [
  "account:health.androidStep.open",
  "account:health.androidStep.permissions",
  "account:health.turnOn",
  "account:health.androidStep.refresh",
] as const;

function StatusDot({
  status,
}: {
  status: HealthPermissionStatus[keyof HealthPermissionStatus];
}) {
  const color =
    status === "granted"
      ? "$success"
      : status === "denied"
        ? "$error"
        : "$text3";
  return <View width={8} height={8} borderRadius={4} backgroundColor={color} />;
}

export function HealthSettingsPresenter({
  provider,
  isAvailable,
  permissionStatus,
  isReading,
  isRequesting,
  stepsToday,
  heartRateLatest,
  onBack,
  onConnect,
  onInstallProvider,
  testID = "health-settings",
}: HealthSettingsPresenterProps) {
  const t = useT();
  const connected = isAvailable && permissionStatus.steps === "granted";
  const isHealthConnect = provider === "health_connect";
  const providerName = isHealthConnect ? "Health Connect" : "Apple Health";
  const troubleshooting = isHealthConnect
    ? HEALTH_CONNECT_TROUBLESHOOTING
    : APPLE_TROUBLESHOOTING;

  return (
    <ScreenShell
      template="pushed"
      title={t("account:menu.health")}
      onBack={onBack}
      backLabel={t("account:goBack")}
      backTestID="health-settings-back"
      testID={testID}
    >
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 16 }}
        testID="health-settings-scroll"
      >
        {/* Hero — Apple Health brand + status headline */}
        <Card pad={20} radius={20} surface={1}>
          <View alignItems="center" gap={12}>
            <View
              width={64}
              height={64}
              borderRadius={32}
              alignItems="center"
              justifyContent="center"
              backgroundColor={
                connected ? toneHex("success").dim : toneHex("ember").dim
              }
            >
              <IconHealth
                size={30}
                color={
                  connected ? toneHex("success").base : toneHex("ember").base
                }
              />
            </View>
            <Text
              fontFamily="$display"
              fontWeight="700"
              fontSize={20}
              letterSpacing={-0.4}
              color="$text"
              textAlign="center"
            >
              {connected
                ? t("account:health.connected", { provider: providerName })
                : t("account:health.connect", { provider: providerName })}
            </Text>
            <Text
              fontFamily="$body"
              fontSize={13}
              lineHeight={19}
              color="$text2"
              textAlign="center"
            >
              {connected
                ? t("account:health.syncing")
                : t("account:health.syncIntro")}
            </Text>

            {!isAvailable ? (
              <View width="100%" gap={10} marginTop={4}>
                <Text
                  fontFamily="$body"
                  fontSize={12}
                  color="$text3"
                  textAlign="center"
                  testID="health-unavailable"
                >
                  {isHealthConnect
                    ? t("account:health.androidUnavailable")
                    : t("account:health.appleUnavailable")}
                </Text>
                {isHealthConnect ? (
                  <Btn
                    tone="ember"
                    variant="filled"
                    size="lg"
                    full
                    onPress={onInstallProvider}
                    icon={<IconHealth {...iconDefaults({ size: 18 })} />}
                    testID="health-install-provider-btn"
                  >
                    {t("account:health.install")}
                  </Btn>
                ) : null}
              </View>
            ) : !connected ? (
              <View width="100%" gap={8} marginTop={4}>
                <Btn
                  tone="ember"
                  variant="filled"
                  size="lg"
                  full
                  onPress={onConnect}
                  disabled={isRequesting}
                  icon={<IconHealth {...iconDefaults({ size: 18 })} />}
                  testID="health-connect-btn"
                >
                  {isRequesting
                    ? t("account:health.requesting")
                    : t("account:health.connect", { provider: providerName })}
                </Btn>
                <Text
                  fontFamily="$body"
                  fontSize={11}
                  color="$text3"
                  textAlign="center"
                >
                  {t("account:health.permission", { provider: providerName })}
                </Text>
              </View>
            ) : (
              <View
                alignItems="center"
                gap={4}
                marginTop={2}
                testID="health-steps-today"
              >
                <Text fontFamily="$body" fontSize={12} color="$text3">
                  {stepsToday != null
                    ? t("account:health.stepsToday", {
                        count: stepsToday,
                        number: formatNumber(stepsToday, currentLanguage()),
                      })
                    : isReading
                      ? t("account:health.reading")
                      : t("account:health.noSteps")}
                </Text>
                {heartRateLatest != null ? (
                  <Text
                    fontFamily="$body"
                    fontSize={12}
                    color="$text3"
                    testID="health-heart-rate-latest"
                  >
                    {t("account:health.latestHeartRate", {
                      rate: Math.round(heartRateLatest),
                    })}
                  </Text>
                ) : null}
              </View>
            )}
          </View>
        </Card>

        {/* Per-metric grant list — what we read from Health */}
        <Card pad={4} radius={16} surface={1}>
          <View paddingHorizontal={12} paddingTop={12} paddingBottom={4}>
            <Text
              fontFamily="$display"
              fontWeight="600"
              fontSize={11}
              letterSpacing={1}
              color="$text3"
            >
              {t("account:health.dataWeSync")}
            </Text>
          </View>
          {METRICS.map((m, i) => (
            <View
              key={m.key}
              flexDirection="row"
              alignItems="center"
              gap={12}
              paddingHorizontal={12}
              paddingVertical={12}
              borderTopWidth={i === 0 ? 0 : 1}
              borderColor="$border"
              testID={`health-metric-${m.key}`}
            >
              <View opacity={0.8}>{m.icon}</View>
              <Text flex={1} fontFamily="$body" fontSize={14} color="$text">
                {m.label}
              </Text>
              <StatusDot status={permissionStatus[m.key]} />
            </View>
          ))}
        </Card>

        {/* Troubleshooting — ported from legacy IOSHealthPermissionsContent */}
        {isAvailable ? (
          <Card pad={16} radius={16} surface={1}>
            <Text
              fontFamily="$display"
              fontWeight="600"
              fontSize={13}
              color="$text"
              marginBottom={10}
            >
              {t("account:health.missing")}
            </Text>
            <View gap={8}>
              {troubleshooting.map((step, i) => (
                <View key={i} flexDirection="row" gap={10}>
                  <Text
                    fontFamily="$display"
                    fontWeight="700"
                    fontSize={12}
                    color={toneHex("ember").base}
                    width={14}
                  >
                    {i + 1}
                  </Text>
                  <Text
                    flex={1}
                    fontFamily="$body"
                    fontSize={13}
                    lineHeight={19}
                    color="$text2"
                  >
                    {t(step)}
                  </Text>
                </View>
              ))}
            </View>
          </Card>
        ) : null}
      </ScrollView>
    </ScreenShell>
  );
}
