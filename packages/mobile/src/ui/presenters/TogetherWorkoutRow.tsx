import { Text, View } from "@tamagui/core";
import {
  TogetherAthleteAvatar,
  TOGETHER_PARTNER_TONES,
  type TogetherAvatarTone,
} from "./TogetherAthleteAvatar";
import { TogetherPill } from "./TogetherPill";
import { IconSettings, iconDefaults } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";

/** Me is primary; partners take info, success and gold in roster order. */
export function togetherMemberTone(
  members: readonly { userId: string }[],
  accountId: string,
  userId: string,
): TogetherAvatarTone {
  if (userId === accountId) return "primary";
  const seat = members
    .filter((m) => m.userId !== accountId)
    .findIndex((m) => m.userId === userId);
  return TOGETHER_PARTNER_TONES[
    Math.max(0, seat) % TOGETHER_PARTNER_TONES.length
  ]!;
}

/**
 * The slim Together strip above the active workout (canvas rows 1b, 2, 3):
 * avatars · status · Invite (host) · End or Leave · settings cog. The
 * avatars are the tabs between your workout and each partner's (row 2).
 */
export function TogetherWorkoutRow(p: {
  members: readonly {
    userId: string;
    /** Yours is your own name, or "" when unknown: only the avatar uses it. */
    name: string;
    avatarUrl?: string | null;
  }[];
  /**
   * The full roster each partner's colour is worked out from, when `members`
   * shows only who is still training; without it a partner who finishes
   * shifts everyone after them to a new colour mid-workout (#522).
   */
  toneMembers?: readonly { userId: string }[];
  selectedId: string;
  accountId?: string;
  status: string;
  /** Tints the status line and dot; "live" is success, "warn" is ember. */
  tone?: "live" | "warn" | "muted";
  onSelect(id: string): void;
  onSettings(): void;
  onInvite?(): void;
  onEnd(): void;
  endLabel?: string;
}) {
  const t = useT();
  const me = p.accountId ?? p.selectedId;
  const statusColor =
    p.tone === "live"
      ? "$successText"
      : p.tone === "warn"
        ? "$emberText"
        : "$text2";
  return (
    <View paddingHorizontal={16} testID="together-workout-row">
      <View
        minHeight={44}
        flexDirection="row"
        alignItems="center"
        gap={8}
        paddingVertical={8}
        paddingHorizontal={10}
        borderRadius={14}
        borderWidth={1}
        borderColor="$border"
        backgroundColor="$surface"
      >
        <View
          flexDirection="row"
          gap={6}
          accessibilityRole="tablist"
          accessibilityLabel={t("together:row.whose")}
        >
          {p.members.map((m) => {
            const mine = m.userId === me;
            return (
              <TogetherAthleteAvatar
                key={m.userId}
                name={m.name}
                avatarUrl={m.avatarUrl}
                tone={togetherMemberTone(
                  p.toneMembers ?? p.members,
                  me,
                  m.userId,
                )}
                selected={m.userId === p.selectedId}
                accessibilityRole="tab"
                accessibilityLabel={
                  mine
                    ? t("together:row.showMine")
                    : t("together:onePhone.row.show", { name: m.name })
                }
                onPress={() => p.onSelect(m.userId)}
              />
            );
          })}
        </View>
        <View flex={1} flexDirection="row" alignItems="center" gap={6}>
          {p.tone === "live" && (
            <View
              width={6}
              height={6}
              borderRadius={99}
              backgroundColor="$successLine"
            />
          )}
          <Text
            flex={1}
            color={statusColor}
            fontFamily="$body"
            fontSize={12}
            lineHeight={16}
            numberOfLines={2}
          >
            {p.status}
          </Text>
        </View>
        {p.onInvite && (
          <TogetherPill onPress={p.onInvite}>
            {t("together:row.invite")}
          </TogetherPill>
        )}
        <TogetherPill onPress={p.onEnd}>
          {p.endLabel ?? t("together:end")}
        </TogetherPill>
        <TogetherPill
          onPress={p.onSettings}
          accessibilityLabel={t("together:settings.title")}
          icon={<IconSettings {...iconDefaults({ size: 16 })} />}
        />
      </View>
    </View>
  );
}
