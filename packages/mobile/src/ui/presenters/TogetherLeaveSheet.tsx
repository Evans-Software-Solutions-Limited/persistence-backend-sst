import { Text, View } from "@tamagui/core";
import { BottomSheet } from "@/ui/components/foundation";
import { IconX, iconDefaults } from "@/ui/components/icons";
import { andNames } from "./onePhone/onePhoneCopy";
import { TogetherBtn } from "./TogetherBtn";
import { TogetherPill } from "./TogetherPill";
import type { WorkoutSession } from "@/domain/models/session";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";

/** Completed sets: a session starts with an empty row per planned set. */
export function loggedSets(workout: WorkoutSession | null | undefined) {
  return (
    workout?.exercises.reduce(
      (n, e) => n + e.sets.filter((s) => s.isCompleted).length,
      0,
    ) ?? 0
  );
}
/** Row 3's toast after leaving: "You left Brad’s session. Your 6 sets are here." */
export function leftCopy(hostName: string | undefined, logged: number) {
  const left = hostName
    ? t("together:leave.left", { name: hostName })
    : t("together:leave.leftHost");
  const kept = logged
    ? t("together:leave.setsHere", { count: logged })
    : t("together:leave.carriesOn");
  return `${left} ${kept}`;
}
export const endedCopy = () => t("together:leave.ended");
export const hostEndedCopy = (hostName: string) =>
  t("together:leave.hostEnded", { name: hostName });
/**
 * The leave warning's count and names, from the partner outbox. Only
 * partners still in the session count: a set typed for someone who has
 * left can never reach them, so leaving loses nothing.
 */
export function unsentFor(
  rows: readonly { ownerId: string; count: number }[],
  name: (id: string) => string,
  present: readonly string[],
) {
  const here = rows.filter((r) => present.includes(r.ownerId));
  const count = here.reduce((n, r) => n + r.count, 0);
  return count ? { count, names: here.map((r) => name(r.ownerId)) } : null;
}
export const leaveFailedCopy = () => t("together:leave.failed");

/** Sets typed into partners' workouts that have not reached them. */
export type TogetherUnsent = { count: number; names: readonly string[] };

/**
 * Canvas row 3 (`Leave.dc.html` phones 2 and 4): the strip's Leave (guest)
 * or End (host) opens one sentence and two buttons with an orange confirm.
 * Leaving keeps your workout; ending lets everyone carry on solo.
 */
export function TogetherLeaveSheet(p: {
  visible: boolean;
  role: "host" | "guest";
  /** The host, for a guest's title; undefined while no name has arrived. */
  hostName?: string;
  /** Everyone else in the session, for a guest's sentence. */
  others: readonly string[];
  /** Your completed sets. */
  loggedSets: number;
  unsent?: TogetherUnsent | null;
  busy?: boolean;
  onStay(): void;
  onConfirm(): void;
}) {
  const t = useT();
  const host = p.role === "host";
  const title = host
    ? t("together:leave.endTitle")
    : p.hostName
      ? t("together:leave.title", { name: p.hostName })
      : t("together:leave.titleHost");
  const body = host
    ? t("together:leave.endBody")
    : [
        p.loggedSets
          ? t("together:leave.bodySets", { count: p.loggedSets })
          : t("together:leave.body"),
        p.others.length
          ? t("together:leave.others", {
              count: p.others.length,
              names: andNames(p.others),
            })
          : "",
      ]
        .filter(Boolean)
        .join(" ");
  const unsent = p.unsent?.count ? p.unsent : null;
  return (
    <BottomSheet
      visible={p.visible}
      onClose={p.onStay}
      height="content"
      contentPadding={{ top: 4, bottom: 28 }}
      testID="together-leave-sheet"
    >
      <View gap={16} accessibilityLabel={title}>
        <View flexDirection="row" alignItems="flex-start" gap={12}>
          <View flex={1} gap={8}>
            <Text
              fontFamily="$display"
              fontWeight="700"
              fontSize={22}
              lineHeight={28}
              letterSpacing={-0.5}
              color="$text"
              accessibilityRole="header"
            >
              {title}
            </Text>
            <Text
              fontFamily="$body"
              fontSize={14}
              lineHeight={20}
              color="$text2"
            >
              {body}
            </Text>
          </View>
          <TogetherPill
            onPress={p.onStay}
            accessibilityLabel={t("close")}
            icon={<IconX {...iconDefaults({ size: 16 })} />}
          />
        </View>
        {unsent && (
          <View
            flexDirection="row"
            gap={10}
            alignItems="flex-start"
            paddingVertical={12}
            paddingHorizontal={14}
            borderRadius={14}
            borderWidth={1}
            borderColor="$emberLine"
            backgroundColor="$emberDim"
            accessibilityRole="alert"
            testID="together-leave-unsent"
          >
            <View
              width={6}
              height={6}
              borderRadius={999}
              backgroundColor="$emberLine"
              marginTop={6}
            />
            <Text
              flex={1}
              fontFamily="$body"
              fontSize={12}
              lineHeight={17}
              color="$text2"
            >
              {t(
                host
                  ? "together:leave.unsentEnd"
                  : "together:leave.unsentLeave",
                { count: unsent.count, names: andNames(unsent.names) },
              )}
            </Text>
          </View>
        )}
        <View flexDirection="row" gap={10}>
          <View flex={1}>
            <TogetherBtn
              variant="ghost"
              onPress={p.onStay}
              testID="together-leave-stay"
            >
              {host ? t("together:leave.keep") : t("together:leave.stay")}
            </TogetherBtn>
          </View>
          <View flex={1.4}>
            <TogetherBtn
              variant="ember"
              onPress={p.onConfirm}
              disabled={p.busy}
              testID="together-leave-confirm"
            >
              {host ? t("together:leave.end") : t("together:leave.action")}
            </TogetherBtn>
          </View>
        </View>
      </View>
    </BottomSheet>
  );
}
