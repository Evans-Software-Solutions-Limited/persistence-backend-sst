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
import { volumeInUnit, weightInUnit, type WeightUnit } from "@/shared/utils";
import { displayLocale } from "@/shared/utils/locale";
import { usePalette } from "@/ui/theme/ColourMode";
import {
  TOGETHER_PARTNER_TONES,
  TogetherAthleteAvatar,
} from "../TogetherAthleteAvatar";
import { TogetherEyebrow } from "../TogetherEyebrow";
import { clock } from "../summaryFormat";
import { FlatRow, Small, useHairline } from "./onePhoneKit";
import { andNames, dayAndTime, personNames, startedWhen } from "./onePhoneCopy";
import { StatusChip } from "./PickPartnersPresenter";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";

/** "4,820", "82.5"; German "4.820", "82,5". */
const numberText = (value: number) =>
  value.toLocaleString(displayLocale("en-GB"), { maximumFractionDigits: 1 });

/** "4 sets · best 100 kg × 6": the heaviest set, then the most reps at it. */
export function bestSetText(row: SummaryExerciseRow, unit: WeightUnit): string {
  const sets = t("together:count.sets", { count: row.sets.length });
  const best = row.sets
    .filter((s) => s.weightKg !== null && s.reps !== null)
    .sort((a, b) => b.weightKg! - a.weightKg! || b.reps! - a.reps!)[0];
  return best
    ? t("together:onePhone.best", {
        sets,
        weight: numberText(weightInUnit(best.weightKg!, unit)),
        unit,
        reps: best.reps,
      })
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
          ? t("together:onePhone.sent.offline")
          : t("together:onePhone.sent.trying"),
        chip: t("together:onePhone.sent.notSent"),
        tone: "amber",
      };
    case "waiting":
      return {
        line: partner.expiresAt
          ? t("together:onePhone.sent.removedIf", {
              date: dayAndTime(partner.expiresAt),
              name: first,
            })
          : undefined,
        chip: t("together:onePhone.sent.waiting"),
        tone: "cyan",
      };
    case "saved":
      return {
        line: partner.resolvedAt
          ? t("together:onePhone.sent.savedAt", {
              date: dayAndTime(partner.resolvedAt),
            })
          : undefined,
        chip: t("together:onePhone.sent.saved"),
        tone: "green",
      };
    case "expired":
      return {
        line: t("together:onePhone.sent.late"),
        chip: t("together:onePhone.sent.expired"),
        tone: "grey",
      };
    case "not_saved":
      return {
        line: partner.declined
          ? t("together:onePhone.sent.declined", { name: first })
          : undefined,
        chip: t("together:onePhone.sent.notSaved"),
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
      ? t("together:onePhone.sent.unsentNote", {
          count: unsent.length,
          names: andNames(unsent.map((p) => personNames(p.displayName).first)),
        })
      : null;
  const only = partners.length === 1 ? partners[0]! : null;
  if (only && shownStatus(only, now) === "waiting") {
    const { first } = personNames(only.displayName);
    return t("together:onePhone.sent.oneNote", { name: first });
  }
  return t("together:onePhone.sent.manyNote");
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
  const hairline = useHairline();
  const { color } = usePalette();
  const t = useT();
  const unit = p.weightUnit ?? "kg";
  const m = p.model;
  const offline = !!p.offline;
  const note = footnote(p.partners, p.now, offline);
  const stats: [string, string][] = [
    [clock(m.durationSeconds), t("together:onePhone.time")],
    [
      numberText(volumeInUnit(m.volumeKg, unit)),
      t("together:onePhone.volume", { unit }),
    ],
    [p.rating === null ? "—" : String(p.rating), t("together:onePhone.effort")],
  ];
  return (
    <ScreenShell
      template="pushed"
      topInset={Platform.OS === "android"}
      onBack={p.onBack}
      backLabel={t("together:onePhone.sent.back")}
      testID="one-phone-saved"
      action={
        <HeaderIconButton
          icon={IconShareUp}
          label={t("together:share")}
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
          style={{ borderColor: hairline }}
        >
          {stats.map(([value, label], i) => (
            <View
              key={label}
              flex={1}
              gap={2}
              paddingVertical={12}
              paddingLeft={i ? 12 : 0}
              borderLeftWidth={i ? 1 : 0}
              style={{ borderColor: hairline }}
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
          <TogetherEyebrow>{t("together:onePhone.sent.with")}</TogetherEyebrow>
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
                          color={color.$emberText}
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
          <TogetherEyebrow>{t("together:onePhone.exercises")}</TogetherEyebrow>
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
