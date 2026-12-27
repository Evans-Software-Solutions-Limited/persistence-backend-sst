import { useState } from "react";
import { Pressable, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { Trophy } from "lucide-react-native";
import type {
  CoachPrHit,
  CoachTrainingReview,
  CoachWorkedRow,
} from "@/domain/models/coachTrainingReview";
import {
  TOP_ROWS,
  changeText,
  drawerSubtitle,
  liftText,
  liftedText,
  musclesText,
  prCards,
  prDate,
  recordResult,
  setsText,
  strengthLabel,
  strengthRegions,
  strengthTone,
  topRows,
  workedLabel,
  workedRegions,
  type MusclesPlace,
  type ReviewRegion,
  type StrengthTone,
} from "@/domain/services/coachTrainingReview.service";
import { MUSCLE_DISPLAY_LABELS } from "@persistence/training-metrics";
import { notSharedLine } from "@/domain/models/coachSharing";
import { BottomSheet } from "@/ui/components/foundation/BottomSheet";
import { MuscleMap } from "@/ui/components/summary/MuscleMap";
import { useT } from "@/ui/hooks/useT";
import { themed, usePalette } from "@/ui/theme/ColourMode";
import { tint } from "@/ui/theme/tint";

/**
 * PER-142 (APP-H2): the client's muscle map on iPhone (canvas C3c Overview,
 * C3.1c Training, C3.1e drawer, C8c expanded row; notes cn11 / n31).
 *
 * - **Worked · last 7 days:** violet by hard sets, gold where a PR this week
 *   trains the muscle; "Muscles hit" rows with sets and weight lifted.
 *   "+N more" is a plain violet text link that opens a drawer (C3.1e).
 * - **Strength · 4 weeks:** each muscle's main lift and its e1RM change.
 * - **PRs hit:** a small swipeable card carousel, under the map.
 *
 * The C8 row shows the small Worked map, top muscles and the PRs, no tabs.
 */

const MAP_HEIGHT: Record<MusclesPlace, number> = {
  overview: 130,
  training: 130,
  row: 90,
};

export type ClientMusclesProps = {
  place: MusclesPlace;
  review: CoachTrainingReview | null;
  /** The server refused: coaching ended, so nothing is shown. */
  denied: boolean;
  /** PER-225: the client switched Workouts off for this coach (PER-212). */
  notShared?: boolean;
  /** The last read failed, and why. */
  failed: false | "offline" | "server";
  /** Showing a kept answer while offline: its "as of" time, else null. */
  offlineAsOf: string | null;
  clientFirst: string;
  weightUnit?: "kg" | "lb";
  onRetry: () => void;
  /** Overview's "Training" link. */
  onOpenTraining?: () => void;
};

export function ClientMusclesPresenter(p: ClientMusclesProps) {
  const t = useT();
  const [tab, setTab] = useState<"worked" | "strength">("worked");
  const [drawer, setDrawer] = useState(false);
  const unit = p.weightUnit ?? "kg";
  const id = `muscles-${p.place}`;

  const body = (() => {
    if (p.notShared) {
      return (
        <Note testID={`${id}-not-shared`}>{notSharedLine(p.clientFirst)}</Note>
      );
    }
    if (p.denied) {
      return (
        <Note testID={`${id}-denied`}>
          {t("coach:muscles.denied", { name: p.clientFirst })}
        </Note>
      );
    }
    if (!p.review) {
      if (!p.failed)
        return <Note testID={`${id}-loading`}>{t("loadingEllipsis")}</Note>;
      return (
        <View flexDirection="row" alignItems="center" gap={8} flexWrap="wrap">
          <Note testID={`${id}-error`}>
            {p.failed === "offline"
              ? t("coach:muscles.offline", { name: p.clientFirst })
              : t("coach:muscles.failed", { name: p.clientFirst })}
          </Note>
          <Link
            label={t("tryAgain")}
            onPress={p.onRetry}
            testID={`${id}-retry`}
          />
        </View>
      );
    }
    const review = p.review;
    return (
      <View gap={10}>
        {p.offlineAsOf ? (
          <Note testID={`${id}-offline`}>
            {t("coach:muscles.offlineAsOf", {
              name: p.clientFirst,
              time: p.offlineAsOf,
            })}
          </Note>
        ) : null}
        {p.place === "row" || tab === "worked" ? (
          <Worked
            review={review}
            place={p.place}
            unit={unit}
            onMore={() => setDrawer(true)}
            testID={id}
          />
        ) : (
          <Strength review={review} unit={unit} testID={id} />
        )}
        {tab === "worked" || p.place === "row" ? (
          <PrsCarousel
            prs={review.prsHit}
            timeZone={review.timezone}
            unit={unit}
            testID={id}
          />
        ) : null}
        <MusclesDrawer
          visible={drawer}
          onClose={() => setDrawer(false)}
          review={review}
          clientFirst={p.clientFirst}
          unit={unit}
        />
      </View>
    );
  })();

  if (p.place === "row") {
    return (
      <View gap={6} testID={id}>
        {body}
      </View>
    );
  }
  return (
    <View gap={8} testID={id}>
      <View flexDirection="row" alignItems="center" gap={8}>
        <Text
          flex={1}
          fontFamily="$body"
          fontWeight="600"
          fontSize={15}
          color="$text"
          accessibilityRole="header"
        >
          {p.place === "overview"
            ? t("coach:muscles.title")
            : t("coach:muscles.short")}
        </Text>
        {p.onOpenTraining ? (
          <Link
            label={t("coach:words.training")}
            onPress={p.onOpenTraining}
            testID={`${id}-training`}
          />
        ) : null}
      </View>
      {p.denied ? null : <MapTabs tab={tab} onChange={setTab} testID={id} />}
      {body}
    </View>
  );
}

function Note(p: { children: string; testID?: string }) {
  return (
    <Text fontFamily="$body" fontSize={12.5} color="$text3" testID={p.testID}>
      {p.children}
    </Text>
  );
}

function Link(p: { label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="link"
      hitSlop={12}
      testID={p.testID}
    >
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={13}
        color="$accentTrainerText"
      >
        {p.label}
      </Text>
    </Pressable>
  );
}

function MapTabs(p: {
  tab: "worked" | "strength";
  onChange: (t: "worked" | "strength") => void;
  testID: string;
}) {
  const t = useT();
  const tabs = [
    ["worked", t("coach:muscles.worked")],
    ["strength", t("coach:muscles.strength")],
  ] as const;
  return (
    <View flexDirection="row" gap={4} accessibilityRole="tablist">
      {tabs.map(([key, label]) => {
        const on = p.tab === key;
        return (
          <Pressable
            key={key}
            onPress={() => p.onChange(key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            testID={`${p.testID}-tab-${key}`}
          >
            <View
              height={34}
              paddingHorizontal={10}
              justifyContent="center"
              borderBottomWidth={2}
              borderBottomColor={on ? "$accentTrainerLine" : "transparent"}
            >
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={13}
                color={on ? "$text" : "$text3"}
              >
                {label}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function Eyebrow(p: { children: string; color?: string; flex?: number }) {
  return (
    <Text
      flex={p.flex}
      fontFamily="$body"
      fontWeight="600"
      fontSize={10}
      letterSpacing={1.4}
      color={(p.color ?? "$text3") as never}
    >
      {p.children.toUpperCase()}
    </Text>
  );
}

/**
 * Level 1–4 is violet at 25 / 50 / 75 / 100 % (canvas `n3b_shade`). Light
 * starts stronger, so level 1 stands off an idle muscle.
 */
const useVioletShades = themed(({ color, pick }) => [
  tint(color.$accentTrainerLine, pick(0.25, 0.34)),
  tint(color.$accentTrainerLine, pick(0.5, 0.56)),
  tint(color.$accentTrainerLine, pick(0.75, 0.78)),
  tint(color.$accentTrainerLine, 1),
]);

/** Gold for a PR; green, red or grey for the change in a muscle's main lift. */
const useToneMarks = themed(
  ({ color }): Record<StrengthTone, { mark: string; text: string }> => ({
    record: { mark: color.$goldLine, text: color.$goldText },
    up: { mark: color.$successLine, text: color.$successText },
    down: { mark: color.$errorLine, text: color.$errorText },
    flat: { mark: color.$text4, text: color.$text3 },
  }),
);

/** The map's regions, each with its tone's colour where it has one. */
function useRegionFills(regions: ReviewRegion[]) {
  const marks = useToneMarks();
  return regions.map(({ tone, ...r }) =>
    tone ? { ...r, fill: marks[tone].mark } : r,
  );
}

function MuscleRow(p: {
  r: CoachWorkedRow;
  unit: "kg" | "lb";
  testID: string;
}) {
  const { r } = p;
  const marks = useToneMarks();
  const shades = useVioletShades();
  const t = useT();
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={8}
      paddingVertical={5}
      borderBottomWidth={1}
      borderBottomColor="$border"
      accessible
      accessibilityLabel={t(
        r.pr ? "coach:muscles.rowPr" : "coach:muscles.row",
        {
          muscle: r.label,
          sets: setsText(r.hardSets),
          lifted: liftedText(r.volumeKg, p.unit),
        },
      )}
      testID={p.testID}
    >
      <View
        width={10}
        height={10}
        borderRadius={3}
        style={{
          backgroundColor: r.pr
            ? marks.record.mark
            : shades[(r.level || 1) - 1],
        }}
      />
      <Text
        flex={1}
        fontFamily="$body"
        fontWeight="500"
        fontSize={13}
        color="$text"
      >
        {r.label}
      </Text>
      <Text fontFamily="$mono" fontSize={12} color="$text2">
        {setsText(r.hardSets)}
      </Text>
      <Text
        width={70}
        textAlign="right"
        fontFamily="$mono"
        fontSize={12}
        color="$text3"
      >
        {liftedText(r.volumeKg, p.unit)}
      </Text>
    </View>
  );
}

function Worked(p: {
  review: CoachTrainingReview;
  place: MusclesPlace;
  unit: "kg" | "lb";
  onMore: () => void;
  testID: string;
}) {
  const t = useT();
  const shades = useVioletShades();
  const regions = useRegionFills(workedRegions(p.review.worked));
  const { shown, more } = topRows(p.review.worked, TOP_ROWS[p.place]);
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={p.place === "row" ? 12 : 16}
    >
      <MuscleMap
        muscles={{
          regions,
          accessibilityLabel: workedLabel(p.review),
        }}
        colors={shades}
        height={MAP_HEIGHT[p.place]}
        gap={4}
        gender={p.review.bodyType}
        testID={`${p.testID}-map`}
      />
      <View flex={1} minWidth={0}>
        <View flexDirection="row" gap={8} paddingBottom={2}>
          <Eyebrow flex={1}>{t("coach:muscles.hit")}</Eyebrow>
          <Eyebrow>{t("coach:muscles.sets")}</Eyebrow>
          <View width={70} alignItems="flex-end">
            <Eyebrow>{t("coach:muscles.liftedTitle")}</Eyebrow>
          </View>
        </View>
        {shown.length === 0 ? (
          <Note testID={`${p.testID}-empty`}>
            {t("coach:muscles.noTraining")}
          </Note>
        ) : (
          shown.map((r) => (
            <MuscleRow
              key={r.muscle}
              r={r}
              unit={p.unit}
              testID={`${p.testID}-row-${r.muscle}`}
            />
          ))
        )}
        {more.length > 0 ? (
          <Pressable
            onPress={p.onMore}
            accessibilityRole="link"
            hitSlop={8}
            style={{ alignSelf: "flex-start", minHeight: 32 }}
            testID={`${p.testID}-more`}
          >
            <Text
              paddingTop={6}
              fontFamily="$body"
              fontWeight="600"
              fontSize={12.5}
              color="$accentTrainerText"
            >
              {t("coach:today.moreCount", { number: more.length })}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function Strength(p: {
  review: CoachTrainingReview;
  unit: "kg" | "lb";
  testID: string;
}) {
  const marks = useToneMarks();
  const shades = useVioletShades();
  const regions = useRegionFills(strengthRegions(p.review.strength));
  const t = useT();
  return (
    <View flexDirection="row" alignItems="center" gap={16}>
      <MuscleMap
        muscles={{
          regions,
          accessibilityLabel: strengthLabel(p.review.strength),
        }}
        colors={shades}
        height={MAP_HEIGHT.training}
        gap={4}
        gender={p.review.bodyType}
        testID={`${p.testID}-strength-map`}
      />
      <View flex={1} minWidth={0}>
        <View flexDirection="row" gap={8} paddingBottom={2}>
          <Eyebrow flex={1}>{t("coach:muscles.strengthTitle")}</Eyebrow>
          <Eyebrow>{t("coach:muscles.change")}</Eyebrow>
        </View>
        {p.review.strength.length === 0 ? (
          <Note testID={`${p.testID}-strength-empty`}>
            {t("coach:muscles.noLifts")}
          </Note>
        ) : (
          p.review.strength.map((r) => {
            const tone = strengthTone(r);
            return (
              <View
                key={r.muscle}
                flexDirection="row"
                alignItems="center"
                gap={8}
                paddingVertical={5}
                borderBottomWidth={1}
                borderBottomColor="$border"
                testID={`${p.testID}-strength-${r.muscle}-${tone}`}
              >
                <View
                  width={10}
                  height={10}
                  borderRadius={3}
                  style={{ backgroundColor: marks[tone].mark }}
                />
                <View flex={1} minWidth={0}>
                  <Text
                    fontFamily="$body"
                    fontWeight="500"
                    fontSize={13}
                    color="$text"
                  >
                    {MUSCLE_DISPLAY_LABELS[r.muscle]}
                  </Text>
                  <Text
                    fontFamily="$body"
                    fontSize={11.5}
                    color="$text3"
                    numberOfLines={1}
                  >
                    {liftText(r, p.unit)}
                    {r.record ? (
                      <Text color="$goldText">{t("coach:muscles.record")}</Text>
                    ) : null}
                  </Text>
                </View>
                <Text
                  fontFamily="$mono"
                  fontWeight="600"
                  fontSize={12}
                  style={{
                    color: marks[tone].text,
                  }}
                >
                  {changeText(r.change1RmPct)}
                </Text>
              </View>
            );
          })
        )}
      </View>
    </View>
  );
}

function PrsCarousel(p: {
  prs: CoachPrHit[];
  timeZone: string;
  unit: "kg" | "lb";
  testID: string;
}) {
  const { color, edge, wash } = usePalette();
  const goldWash = wash("gold", 0.08);
  const goldEdge = edge("gold", 0.3);
  const t = useT();
  const cards = prCards(p.prs);
  if (cards.length === 0) return null;
  return (
    <View gap={8} marginTop={4}>
      <View flexDirection="row" alignItems="baseline" gap={8}>
        <Eyebrow flex={1} color="$goldText">
          {t("coach:muscles.prs", { number: cards.length })}
        </Eyebrow>
        <Text fontFamily="$body" fontWeight="500" fontSize={11} color="$text3">
          {t("coach:muscles.swipe")}
        </Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={138}
        decelerationRate="fast"
        accessibilityRole="list"
        accessibilityLabel={t("coach:muscles.prsLabel", {
          count: cards.length,
        })}
        contentContainerStyle={{ gap: 8, paddingRight: 16 }}
        testID={`${p.testID}-prs`}
      >
        {cards.map((c) => (
          <View
            key={c.exerciseId}
            width={130}
            padding={12}
            borderRadius={14}
            borderWidth={1}
            gap={3}
            style={{
              backgroundColor: goldWash,
              borderColor: goldEdge,
            }}
            testID={`${p.testID}-pr-${c.exerciseId}`}
          >
            <Trophy size={16} color={color.$goldText} strokeWidth={1.75} />
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={13}
              lineHeight={17}
              color="$text"
              numberOfLines={1}
            >
              {c.exerciseName}
            </Text>
            <Text
              fontFamily="$mono"
              fontWeight="600"
              fontSize={16}
              color="$goldBright"
            >
              {recordResult(c.recordType, c.value, p.unit)}
            </Text>
            <Text fontFamily="$body" fontSize={11} color="$text3">
              {[prDate(c.achievedAt, p.timeZone), musclesText(c.muscles)]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

/** C3.1e: every muscle worked, in a drawer. */
function MusclesDrawer(p: {
  visible: boolean;
  onClose: () => void;
  review: CoachTrainingReview;
  clientFirst: string;
  unit: "kg" | "lb";
}) {
  const t = useT();
  return (
    <BottomSheet
      visible={p.visible}
      onClose={p.onClose}
      title={t("coach:muscles.hit")}
      accent="trainer"
      height="tall"
    >
      <View gap={6} paddingBottom={16} testID="muscles-drawer">
        <Text fontFamily="$body" fontSize={12.5} color="$text3">
          {drawerSubtitle(p.clientFirst, p.review, p.unit)}
        </Text>
        <View flexDirection="row" gap={8} paddingTop={6}>
          <Eyebrow flex={1}>{t("coach:muscles.muscle")}</Eyebrow>
          <Eyebrow>{t("coach:muscles.sets")}</Eyebrow>
          <View width={70} alignItems="flex-end">
            <Eyebrow>{t("coach:muscles.liftedTitle")}</Eyebrow>
          </View>
        </View>
        {p.review.worked.map((r) => (
          <MuscleRow
            key={r.muscle}
            r={r}
            unit={p.unit}
            testID={`muscles-drawer-row-${r.muscle}`}
          />
        ))}
        <Text fontFamily="$body" fontSize={11.5} color="$text3" marginTop={6}>
          {t("coach:muscles.gold")}
        </Text>
      </View>
    </BottomSheet>
  );
}
