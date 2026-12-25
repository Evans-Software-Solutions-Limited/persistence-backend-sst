import { useId, type ReactNode, type RefObject } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
} from "react-native";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Stop,
} from "react-native-svg";
import { Text, View } from "@tamagui/core";
import { ErrorState, PLogoDrawLoader } from "@/ui/components";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { HeaderIconButton } from "@/ui/components/foundation";
import {
  IconBolt,
  IconCalendar,
  IconCrown,
  IconDumbbell,
  IconFlame,
  IconMedal,
  IconSettings,
  IconSparkles,
} from "@/ui/components/icons";
import type { PersonalRecord } from "@/domain/models/record";
import type { WeightUnit } from "@/shared/utils";
import { MuscleMap } from "@/ui/components/summary/MuscleMap";
import type { BodyMapShading } from "@/domain/services/youPage";
import {
  miniChart,
  type ChangeView,
  type TimedValue,
} from "@/domain/services/historyChart";
import type { ApiError } from "@/shared/errors";
import { usePalette } from "@/ui/theme/ColourMode";
import {
  AddPhotosButton,
  EmptyPhotoRow,
  PhotoRow,
  type PhotoPoseLabel,
  type PhotoTileView,
} from "./progressPhotos/PhotoTile";
import { RecentPRsSection } from "./RecentPRsSection";
import {
  Eyebrow,
  LiftRow,
  NavRow,
  SectionHead,
  Strip,
  useShadeFills,
  type LiftRowData,
} from "./you/youKit";
import { useT } from "@/ui/hooks/useT";

/**
 * <YouPresenter> — the athlete You page, canvas Y1 → Y1b → Y1c as one
 * scroll (PER-141, signed off 18 Nov; note `yn1`), with Recent PRs after
 * Badges (PER-247, canvas Y1):
 *
 *   app header (PER-242, canvas FA5) · coaches · gallery · badges · recent PRs ·
 *   muscles last 7 days ·
 *   last 7 days strip · weight / body fat / steps tiles · History ·
 *   top lifts last 7 days · See a recap
 *
 * Pure. Cache-first: renders whatever the container hands in and blocks on
 * a loader or error only when nothing at all is cached.
 *
 * Seams owned by other tickets:
 * - `coaches` — APP-A3 (PER-126): several coaches from the cached
 *   `GET /users/me/coaching`; a row opens that coach in the Coach tab.
 *   The canvas draws the coaches, then "Have a coach's code?"; coach
 *   requests are reviewed from their notification (PER-183).
 * - `gallery` — APP-F1 (PER-137): the latest set's three photos ("Gallery ·
 *   25 Oct", See all → Y3; a tile → Y3c). With no photos yet: "Gallery",
 *   three empty grey blocks and "Add photos". Null hides it.
 */

export type YouCoach = {
  id: string;
  initials: string;
  name: string;
  subtitle?: string;
};

export type YouBadge = {
  label: string;
  earned: boolean;
  icon: "flame" | "bolt" | "dumbbell" | "medal" | "crown";
};

export type YouGallery = {
  /** The latest set, or null with no photos yet. */
  setId: string | null;
  /** "25 Oct", or null with no photos yet. */
  dateLabel: string | null;
  photos: PhotoTileView[];
};

export type YouMuscles = {
  shading: BodyMapShading;
  gender: "male" | "female";
  trainNext: { text: string; hint: string } | null;
  rest: { text: string; hint: string } | null;
};

export type YouTile = {
  value: string | null;
  unit: string;
  /** When the latest reading was taken: "Today", "12 Dec". */
  detail: string | null;
  /** "▼ 1.2 kg · 30 days"; null with nothing to compare. */
  change: ChangeView | null;
  /** The readings the change covers, oldest first, for the mini chart. */
  series: readonly TimedValue[];
};

export type YouSteps = {
  today: string | null;
  detail: string | null;
  /** Seven days, oldest first; null for a day with no reading. */
  days: readonly (number | null)[];
  /** The seven-day average, drawn as a dashed line over the bars. */
  average: number | null;
  accessibilityLabel: string;
};

export type YouPresenterProps = {
  coaches: readonly YouCoach[];
  gallery: YouGallery | null;
  badges: readonly YouBadge[];
  recentPRs: PersonalRecord[];
  weightUnit: WeightUnit;
  muscles: YouMuscles;
  lastSevenDays: { workouts: string; volume: string; time: string };
  weight: YouTile;
  bodyFat: YouTile;
  steps: YouSteps;
  topLifts: readonly LiftRowData[];

  hasData: boolean;
  isLoading: boolean;
  isRefreshing: boolean;
  error?: ApiError | null;

  onRefresh(): void;
  onOpenSettings(): void;
  onOpenCoach?: (id: string) => void;
  onOpenAcceptInvite(): void;
  onOpenBadges(): void;
  onOpenPRHistory(): void;
  onOpenWeight(): void;
  onOpenBodyFat(): void;
  onOpenSteps(): void;
  onOpenHistory(): void;
  onOpenRecap(): void;
  onOpenGallery?: () => void;
  onOpenGalleryPhoto?: (setId: string, pose: PhotoPoseLabel) => void;
  onAddPhotos?: () => void;
  scrollRef?: RefObject<ScrollViewInstance | null>;
};

export function YouPresenter(p: YouPresenterProps) {
  const t = useT();
  const { color } = usePalette();
  const shell = (children: ReactNode) => (
    <ScreenShell
      template="tab"
      title={t("tabs.you")}
      actions={
        <HeaderIconButton
          icon={IconSettings}
          label={t("train:you.settings")}
          onPress={p.onOpenSettings}
          testID="you-settings"
        />
      }
      testID="you-screen"
    >
      {children}
    </ScreenShell>
  );

  if (p.isLoading && !p.hasData) {
    return shell(
      <View
        flex={1}
        alignItems="center"
        justifyContent="center"
        testID="you-loader"
      >
        <PLogoDrawLoader />
      </View>,
    );
  }
  if (p.error && !p.hasData) {
    return shell(
      <View flex={1} testID="you-error-state">
        <ErrorState message={t("train:you.loadError")} onRetry={p.onRefresh} />
      </View>,
    );
  }

  const earned = p.badges.filter((b) => b.earned).length;

  return shell(
    <ScrollView
      ref={p.scrollRef}
      testID="you-scroll"
      contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 140 }}
      refreshControl={
        <RefreshControl refreshing={p.isRefreshing} onRefresh={p.onRefresh} />
      }
    >
      <Coaching {...p} />

      {p.gallery && (
        <GalleryRow
          gallery={p.gallery}
          onOpenGallery={p.onOpenGallery}
          onOpenPhoto={p.onOpenGalleryPhoto}
          onAddPhotos={p.onAddPhotos}
        />
      )}

      <SectionHead
        title={t("train:you.badgesTitle")}
        link={{
          label: t("train:you.badgesLink", {
            earned,
            total: p.badges.length,
          }),
          onPress: p.onOpenBadges,
          testID: "you-badges-all",
        }}
      />
      <View flexDirection="row" gap={6} marginTop={8} testID="you-badges">
        {p.badges.map((b) => (
          <Badge key={b.label} badge={b} />
        ))}
      </View>

      <View marginTop={22}>
        <RecentPRsSection
          prs={p.recentPRs}
          weightUnit={p.weightUnit}
          linkLabel={t("train:you.prHistory")}
          onOpenAll={p.onOpenPRHistory}
          testID="you-prs"
        />
      </View>

      <SectionHead title={t("train:you.musclesTitle")} />
      <Muscles muscles={p.muscles} />

      <SectionHead title={t("train:you.last7")} />
      <Strip
        testID="you-last7"
        items={[
          {
            value: p.lastSevenDays.workouts,
            label: t("train:you.strip.workouts"),
          },
          { value: p.lastSevenDays.volume, label: t("train:you.strip.volume") },
          { value: p.lastSevenDays.time, label: t("train:you.strip.time") },
        ]}
      />

      <View flexDirection="row" gap={8} marginTop={12}>
        <LineTile
          label={t("train:you.tileWeight")}
          tile={p.weight}
          onPress={p.onOpenWeight}
          testID="you-weight"
        />
        <LineTile
          label={t("train:you.tileBodyFat")}
          tile={p.bodyFat}
          onPress={p.onOpenBodyFat}
          testID="you-bodyfat"
        />
      </View>
      <StepsTile steps={p.steps} onPress={p.onOpenSteps} />

      <View marginTop={22}>
        <NavRow
          borderTop
          leading={<IconCalendar size={20} color={color.$primaryText} />}
          title={t("train:you.historyTitle")}
          subtitle={t("train:you.historySubtitle")}
          onPress={p.onOpenHistory}
          testID="you-history"
        />
      </View>

      {/* The canvas draws no empty state: no lifts, no section (PER-183). */}
      {p.topLifts.length > 0 && (
        <>
          <SectionHead title={t("train:you.topLifts")} />
          <View marginTop={4} testID="you-top-lifts">
            {p.topLifts.map((l) => (
              <LiftRow key={l.key} lift={l} testID={`you-lift-${l.rank}`} />
            ))}
          </View>
        </>
      )}

      <Pressable
        onPress={p.onOpenRecap}
        accessibilityRole="button"
        testID="you-recap"
        style={{ marginTop: 22 }}
      >
        <View
          height={52}
          borderRadius={14}
          backgroundColor="$primary"
          outlineWidth={1}
          outlineColor="$primaryEdge"
          outlineOffset={-1}
          flexDirection="row"
          alignItems="center"
          justifyContent="center"
          gap={8}
        >
          <IconSparkles size={16} color={color.$primaryInk} />
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={15}
            lineHeight={18}
            color="$primaryInk"
          >
            {t("train:you.seeRecap")}
          </Text>
        </View>
      </Pressable>
      <Text
        fontFamily="$body"
        fontSize={12}
        color="$text3"
        marginTop={8}
        textAlign="center"
      >
        {t("train:you.recapSubtitle")}
      </Text>
    </ScrollView>,
  );
}

function Coaching(p: YouPresenterProps) {
  const t = useT();
  return (
    <View testID="you-coaches">
      <Eyebrow>{t("train:you.coaches")}</Eyebrow>
      <View marginTop={4}>
        {p.coaches.map((c) => (
          <NavRow
            key={c.id}
            leading={
              <View
                width={40}
                height={40}
                borderRadius={999}
                backgroundColor="$accentTrainerDim"
                alignItems="center"
                justifyContent="center"
              >
                <Text
                  fontFamily="$display"
                  fontWeight="700"
                  fontSize={13}
                  color="$accentTrainerText"
                >
                  {c.initials}
                </Text>
              </View>
            }
            title={c.name}
            subtitle={c.subtitle}
            onPress={p.onOpenCoach ? () => p.onOpenCoach!(c.id) : undefined}
            testID={`you-coach-${c.id}`}
          />
        ))}
        <NavRow
          title={t("train:you.haveCode")}
          subtitle={t("train:you.haveCodeSubtitle")}
          trailing={
            <Chip
              label={t("train:you.enterCode")}
              onPress={p.onOpenAcceptInvite}
              testID="you-accept-invite-button"
            />
          }
          testID="you-accept-invite-entry"
        />
      </View>
    </View>
  );
}

/** Canvas `.chip` in the coach colour, 36pt tall. */
function Chip(p: { label: string; onPress(): void; testID?: string }) {
  const { edge } = usePalette();
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      hitSlop={4}
      testID={p.testID}
    >
      <View
        height={36}
        paddingHorizontal={12}
        borderRadius={999}
        borderWidth={1}
        borderColor={edge("accentTrainer", 0.45)}
        backgroundColor="$surface"
        alignItems="center"
        justifyContent="center"
      >
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={12}
          color="$accentTrainerText"
        >
          {p.label}
        </Text>
      </View>
    </Pressable>
  );
}

function GalleryRow(p: {
  gallery: YouGallery;
  onOpenGallery?: () => void;
  onOpenPhoto?: (setId: string, pose: PhotoPoseLabel) => void;
  onAddPhotos?: () => void;
}) {
  const t = useT();
  const { setId, dateLabel, photos } = p.gallery;
  if (!setId || !dateLabel || photos.length === 0) {
    return (
      <View testID="you-gallery">
        <SectionHead title={t("train:you.gallery")} />
        <EmptyPhotoRow testID="you-gallery-empty" />
        {p.onAddPhotos && (
          <AddPhotosButton
            onPress={p.onAddPhotos}
            marginTop={10}
            testID="you-gallery-add"
          />
        )}
      </View>
    );
  }
  return (
    <View testID="you-gallery">
      <SectionHead
        title={t("train:you.galleryDated", { date: dateLabel })}
        link={
          p.onOpenGallery
            ? {
                label: t("train:you.seeAll"),
                onPress: p.onOpenGallery,
                testID: "you-gallery-all",
              }
            : undefined
        }
      />
      <PhotoRow
        photos={photos}
        dateLabel={dateLabel}
        onOpen={(pose) => p.onOpenPhoto?.(setId, pose)}
        testID="you-gallery-tiles"
      />
    </View>
  );
}

const BADGE_ICON: Record<YouBadge["icon"], typeof IconFlame> = {
  flame: IconFlame,
  bolt: IconBolt,
  dumbbell: IconDumbbell,
  medal: IconMedal,
  crown: IconCrown,
};

function Badge({ badge }: { badge: YouBadge }) {
  const t = useT();
  const { color, edge, pick, wash } = usePalette();
  const Icon = BADGE_ICON[badge.icon];
  const tint = badge.earned
    ? color.$emberText
    : pick(color.$surface5, color.$text4);
  return (
    <View
      flex={1}
      height={72}
      borderRadius={14}
      alignItems="center"
      justifyContent="center"
      gap={6}
      backgroundColor={badge.earned ? wash("ember", 0.12) : "$surface"}
      borderWidth={1}
      borderColor={badge.earned ? edge("ember", 0.35) : "$border"}
      accessible
      accessibilityLabel={t(
        badge.earned ? "train:you.badgeEarned" : "train:you.badgeNotYet",
        { label: badge.label },
      )}
      testID={`you-badge-${badge.label}${badge.earned ? "-earned" : ""}`}
    >
      <Icon size={20} color={tint} />
      <Text
        fontFamily="$display"
        fontWeight="600"
        fontSize={12}
        letterSpacing={0.5}
        color={tint}
      >
        {badge.label}
      </Text>
      {badge.earned && (
        <View
          position="absolute"
          top={6}
          right={6}
          width={7}
          height={7}
          borderRadius={999}
          backgroundColor="$emberLine"
        />
      )}
    </View>
  );
}

function Muscles({ muscles }: { muscles: YouMuscles }) {
  const t = useT();
  const shades = useShadeFills();
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={12}
      marginTop={6}
      testID="you-muscles"
    >
      <MuscleMap
        muscles={muscles.shading}
        height={160}
        gap={2}
        gender={muscles.gender}
        testID="you-muscle-map"
      />
      <View flex={1} gap={10}>
        {muscles.trainNext && (
          <MuscleGroup
            label={t("train:you.trainNext")}
            labelColor="$text2"
            group={muscles.trainNext}
            testID="you-train-next"
          />
        )}
        {muscles.rest && (
          <MuscleGroup
            label={t("train:you.rest")}
            labelColor="$primaryText"
            group={muscles.rest}
            testID="you-rest"
          />
        )}
        <View
          flexDirection="row"
          alignItems="center"
          gap={5}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Text
            fontFamily="$display"
            fontWeight="500"
            fontSize={10.5}
            color="$text3"
          >
            {t("train:you.legendTrain")}
          </Text>
          {shades.map((c) => (
            <View
              key={c}
              width={12}
              height={8}
              borderRadius={3}
              backgroundColor={c}
            />
          ))}
          <Text
            fontFamily="$display"
            fontWeight="500"
            fontSize={10.5}
            color="$text3"
          >
            {t("train:you.legendRest")}
          </Text>
        </View>
      </View>
    </View>
  );
}

function MuscleGroup(p: {
  label: string;
  labelColor: string;
  group: { text: string; hint: string };
  testID: string;
}) {
  return (
    <View testID={p.testID}>
      <Text
        fontFamily="$display"
        fontWeight="600"
        fontSize={10}
        lineHeight={14}
        letterSpacing={2.6}
        textTransform="uppercase"
        color={p.labelColor}
      >
        {p.label}
      </Text>
      <Text
        fontFamily="$display"
        fontWeight="600"
        fontSize={14}
        lineHeight={19}
        color="$text"
      >
        {p.group.text}
      </Text>
      <Text fontFamily="$body" fontSize={11.5} lineHeight={15} color="$text3">
        {p.group.hint}
      </Text>
    </View>
  );
}

function TileShell(p: {
  children: ReactNode;
  onPress?: () => void;
  minHeight: number;
  testID: string;
  label: string;
}) {
  const body = (
    <View
      borderRadius={16}
      backgroundColor="$surface"
      borderWidth={1}
      borderColor="$border"
      paddingVertical={12}
      paddingHorizontal={14}
      gap={2}
      minHeight={p.minHeight}
    >
      {p.children}
    </View>
  );
  return p.onPress ? (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={p.label}
      style={{ flex: 1 }}
      testID={p.testID}
    >
      {body}
    </Pressable>
  ) : (
    <View flex={1} testID={p.testID}>
      {body}
    </View>
  );
}

function TileValue(p: { value: string | null; unit: string }) {
  return (
    <Text
      fontFamily="$mono"
      fontWeight="700"
      fontSize={24}
      lineHeight={30}
      color="$text"
    >
      {p.value ?? "—"}
      {p.value != null && (
        <Text
          fontFamily="$display"
          fontWeight="500"
          fontSize={12}
          color="$text3"
        >
          {` ${p.unit}`}
        </Text>
      )}
    </Text>
  );
}

const TILE_TONE: Record<ChangeView["tone"], string> = {
  good: "$successText",
  bad: "$emberText",
  neutral: "$text2",
};

function LineTile(p: {
  label: string;
  tile: YouTile;
  onPress(): void;
  testID: string;
}) {
  const t = useT();
  const { tile } = p;
  return (
    <TileShell
      onPress={p.onPress}
      minHeight={118}
      testID={p.testID}
      label={[
        p.label,
        tile.value ? `${tile.value} ${tile.unit}` : null,
        tile.detail,
        tile.change?.text
          .replace("▲", t("train:you.up"))
          .replace("▼", t("train:you.down")),
      ]
        .filter(Boolean)
        .join(", ")}
    >
      <View
        flexDirection="row"
        justifyContent="space-between"
        alignItems="baseline"
      >
        <Text
          fontFamily="$display"
          fontWeight="500"
          fontSize={13}
          color="$text2"
        >
          {p.label}
        </Text>
        {!!tile.detail && (
          <Text fontFamily="$body" fontSize={11.5} color="$text3">
            {tile.detail}
          </Text>
        )}
      </View>
      <TileValue value={tile.value} unit={tile.unit} />
      <Text
        fontFamily="$mono"
        fontSize={11.5}
        lineHeight={16}
        color={tile.change ? TILE_TONE[tile.change.tone] : "$text3"}
        testID={`${p.testID}-change`}
      >
        {tile.change?.text ??
          (tile.value ? t("train:you.nothingToCompare") : " ")}
      </Text>
      <MiniChart series={tile.series} />
    </TileShell>
  );
}

const MINI_W = 150;
const MINI_H = 34;

/**
 * The tile chart: the readings behind the change, scaled to their own
 * low–high (not from zero) so a kilo shows, with the latest marked.
 */
function MiniChart({ series }: { series: readonly TimedValue[] }) {
  const { color } = usePalette();
  // Each tile's gradient gets its own id so two tiles never share a fill.
  const fillId = `tileFill${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const chart = miniChart(series, { w: MINI_W, h: MINI_H });
  if (!chart) return <View height={MINI_H} />;
  return (
    <View
      height={MINI_H}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="you-sparkline"
    >
      <Svg width="100%" height={MINI_H} viewBox={`0 0 ${MINI_W} ${MINI_H}`}>
        <Defs>
          <LinearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
            <Stop
              offset="0"
              stopColor={color.$primaryLine}
              stopOpacity={0.25}
            />
            <Stop offset="1" stopColor={color.$primaryLine} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Path d={chart.area} fill={`url(#${fillId})`} />
        <Path
          d={chart.line}
          fill="none"
          stroke={color.$primaryLine}
          strokeWidth={2}
          strokeLinecap="round"
        />
        <Circle
          testID="you-sparkline-latest"
          cx={chart.last[0]}
          cy={chart.last[1]}
          r={3.5}
          fill={color.$primaryLine}
          stroke={color.$surface}
          strokeWidth={1.5}
        />
      </Svg>
    </View>
  );
}

function StepsTile({ steps, onPress }: { steps: YouSteps; onPress(): void }) {
  const t = useT();
  const { edge } = usePalette();
  const max = Math.max(1, ...steps.days.map((d) => d ?? 0));
  return (
    <View marginTop={8}>
      <TileShell
        onPress={onPress}
        minHeight={104}
        testID="you-steps"
        label={t("train:you.stepsHistory")}
      >
        <View
          flexDirection="row"
          justifyContent="space-between"
          alignItems="baseline"
        >
          <Text
            fontFamily="$display"
            fontWeight="500"
            fontSize={13}
            color="$text2"
          >
            {t("train:you.steps")}
          </Text>
          {!!steps.detail && (
            <Text fontFamily="$body" fontSize={11.5} color="$text3">
              {steps.detail}
            </Text>
          )}
        </View>
        <TileValue value={steps.today} unit={t("train:you.todayUnit")} />
        <View
          flexDirection="row"
          gap={6}
          alignItems="flex-end"
          height={34}
          accessible
          accessibilityRole="image"
          accessibilityLabel={steps.accessibilityLabel}
          testID="you-steps-bars"
        >
          {steps.average != null ? (
            <View
              testID="you-steps-average-line"
              position="absolute"
              left={0}
              right={0}
              bottom={Math.round((steps.average / max) * 34)}
              borderTopWidth={1}
              borderStyle="dashed"
              borderColor="$text2"
              pointerEvents="none"
            />
          ) : null}
          {steps.days.map((d, i) => (
            <View
              key={i}
              flex={1}
              height={d ? Math.max(2, Math.round((d / max) * 34)) : 2}
              borderTopLeftRadius={4}
              borderTopRightRadius={4}
              borderBottomLeftRadius={2}
              borderBottomRightRadius={2}
              backgroundColor={
                i === steps.days.length - 1
                  ? "$primaryLine"
                  : edge("primary", 0.45)
              }
            />
          ))}
        </View>
      </TileShell>
    </View>
  );
}
