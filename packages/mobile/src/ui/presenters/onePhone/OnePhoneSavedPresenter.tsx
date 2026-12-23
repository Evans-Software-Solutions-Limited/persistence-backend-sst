import { Platform, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { HeaderIconButton } from "@/ui/components/foundation/HeaderBar";
import { IconShareUp, IconWifiOff } from "@/ui/components/icons";
import {
  shownStatus,
  type OnePhoneSentPartner,
} from "@/domain/services/onePhoneSession";
import type {
  SummaryExerciseRow,
  WorkoutSummaryModel,
} from "@/domain/services/workoutSummary";
import type { WeightUnit } from "@/shared/utils";
import { color } from "@/ui/theme/tokens";
import {
  TOGETHER_PARTNER_TONES,
  TogetherAthleteAvatar,
} from "../TogetherAthleteAvatar";
import { TogetherEyebrow } from "../TogetherEyebrow";
import { clock, volumeText, weightText } from "../summaryFormat";
import { FlatRow, HAIRLINE, Small } from "./onePhoneKit";
import { andNames, dayAndTime, personNames, startedWhen } from "./onePhoneCopy";
import { StatusChip } from "./PickPartnersPresenter";

/** "4 sets · best 100 kg × 6": the heaviest set, then the most reps at it. */
export function bestSetText(row: SummaryExerciseRow, unit: WeightUnit): string {
  const sets = `${row.sets.length} ${row.sets.length === 1 ? "set" : "sets"}`;
  const best = row.sets
    .filter((s) => s.weightKg !== null && s.reps !== null)
    .sort((a, b) => b.weightKg! - a.weightKg! || b.reps! - a.reps!)[0];
  return best
    ? `${sets} · best ${weightText(best.weightKg!, unit)} ${unit} × ${best.reps}`
    : sets;
}

/** What one partner's half says, and nothing about why (canvas A12–A14). */
function statusOf(
  partner: OnePhoneSentPartner,
  now: number,
  offline: boolean,
): { line?: string; chip: string; tone: "cyan" | "green" | "grey" | "amber" } {
  const { first } = personNames(partner.displayName);
  switch (shownStatus(partner, now)) {
    case "unsent":
      return {
        line: offline
          ? "Will send when you’re back online"
          : "We’ll keep trying. It’s saved on this phone until then.",
        chip: "Not sent",
        tone: "amber",
      };
    case "waiting":
      return {
        line: partner.expiresAt
          ? `Removed ${dayAndTime(partner.expiresAt)} if ${first} doesn’t save it`
          : undefined,
        chip: "Waiting",
        tone: "cyan",
      };
    case "saved":
      return {
        line: partner.resolvedAt
          ? `Saved ${dayAndTime(partner.resolvedAt)}`
          : undefined,
        chip: "Saved",
        tone: "green",
      };
    case "expired":
      return {
        line: "Not saved within 2 days",
        chip: "Expired",
        tone: "grey",
      };
    case "not_saved":
      return {
        line: partner.declined ? `${first} chose not to save it` : undefined,
        chip: "Not saved",
        tone: "grey",
      };
  }
}

/** The line under the partners. */
function footnote(
  partners: readonly OnePhoneSentPartner[],
  now: number,
  offline: boolean,
): string | null {
  const unsent = partners.filter((p) => p.status === "unsent");
  if (unsent.length)
    return offline
      ? `Your own workout is saved on this phone. ${andNames(
          unsent.map((p) => personNames(p.displayName).first),
        )} ${unsent.length === 1 ? "gets" : "get"} theirs once you’re online; their 2 days start then.`
      : null;
  const only = partners.length === 1 ? partners[0]! : null;
  if (only && shownStatus(only, now) === "waiting") {
    const { first } = personNames(only.displayName);
    return `You’ll see when ${first} saves it. Their changes to sets and ratings stay private to ${first}.`;
  }
  return "Each partner decides for themselves. You see the outcome, never their edits.";
}

/** Canvas A12–A14: my own saved workout, and how each partner's half stands. */
export function OnePhoneSavedPresenter(p: {
  model: WorkoutSummaryModel;
  rating: number | null;
  partners: readonly OnePhoneSentPartner[];
  now: number;
  offline?: boolean;
  weightUnit?: WeightUnit;
  onBack(): void;
  onShare(): void;
}) {
  const unit = p.weightUnit ?? "kg";
  const m = p.model;
  const offline = !!p.offline;
  const note = footnote(p.partners, p.now, offline);
  const stats: [string, string][] = [
    [clock(m.durationSeconds), "Time"],
    [volumeText(m.volumeKg, unit), `${unit} volume`],
    [p.rating === null ? "—" : String(p.rating), "Effort"],
  ];
  return (
    <ScreenShell
      template="pushed"
      topInset={Platform.OS === "android"}
      onBack={p.onBack}
      backLabel="Back to history"
      testID="one-phone-saved"
      action={
        <HeaderIconButton
          icon={IconShareUp}
          label="Share"
          onPress={p.onShare}
        />
      }
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 40,
          gap: 12,
        }}
      >
        <View gap={4}>
          <TogetherEyebrow>{startedWhen(m.startedAt)}</TogetherEyebrow>
          <Text
            fontFamily="$display"
            fontWeight="800"
            fontSize={30}
            lineHeight={36}
            letterSpacing={-1}
            color="$text"
            accessibilityRole="header"
          >
            {m.name}
          </Text>
        </View>
        <View
          flexDirection="row"
          borderTopWidth={1}
          borderBottomWidth={1}
          style={{ borderColor: HAIRLINE }}
        >
          {stats.map(([value, label], i) => (
            <View
              key={label}
              flex={1}
              gap={2}
              paddingVertical={12}
              paddingLeft={i ? 12 : 0}
              borderLeftWidth={i ? 1 : 0}
              style={{ borderColor: HAIRLINE }}
              accessible
              accessibilityLabel={`${label}: ${value}`}
            >
              <Text
                fontFamily="$mono"
                fontWeight="700"
                fontSize={18}
                lineHeight={22}
                color="$text"
              >
                {value}
              </Text>
              <Text
                fontFamily="$display"
                fontWeight="600"
                fontSize={9.5}
                lineHeight={12}
                letterSpacing={0.6}
                textTransform="uppercase"
                color="$text3"
              >
                {label}
              </Text>
            </View>
          ))}
        </View>
        <View paddingTop={6}>
          <TogetherEyebrow>Trained with · one phone</TogetherEyebrow>
        </View>
        <View>
          {p.partners.map((partner, i) => {
            const status = statusOf(partner, p.now, offline);
            const { full } = personNames(partner.displayName);
            return (
              <FlatRow
                key={partner.userId}
                first={i === 0}
                leading={
                  <TogetherAthleteAvatar
                    name={full}
                    avatarUrl={partner.avatarUrl}
                    size={36}
                    tone={TOGETHER_PARTNER_TONES[i]}
                  />
                }
                title={full}
                subtitle={status.line}
                trailing={
                  <StatusChip
                    tone={status.tone}
                    icon={
                      status.tone === "amber" ? (
                        <IconWifiOff
                          size={11}
                          color={color.$ember}
                          strokeWidth={2}
                        />
                      ) : undefined
                    }
                  >
                    {status.chip}
                  </StatusChip>
                }
                testID={`one-phone-status-${partner.userId}`}
              />
            );
          })}
        </View>
        {!!note && <Small>{note}</Small>}
        <View paddingTop={8}>
          <TogetherEyebrow>Exercises</TogetherEyebrow>
        </View>
        <View>
          {m.exercises.map((row, i) => (
            <FlatRow
              key={row.id}
              first={i === 0}
              leading={
                <Text
                  width={22}
                  fontFamily="$mono"
                  fontSize={16}
                  lineHeight={20}
                  color="$text3"
                >
                  {String(i + 1)}
                </Text>
              }
              title={row.name}
              subtitle={bestSetText(row, unit)}
            />
          ))}
        </View>
      </ScrollView>
    </ScreenShell>
  );
}
