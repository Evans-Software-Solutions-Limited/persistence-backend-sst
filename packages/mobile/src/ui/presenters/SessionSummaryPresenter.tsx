/**
 * SessionSummaryPresenter — the finish pages (PER-60 canvas row 3c,
 * `Summary.dc.html` phones 6–11, note `n3b_cards`).
 *
 * Up to six full-screen pages that swipe sideways only and never scroll
 * down: Totals, Muscles worked, Exercises (six rows), Volume by exercise
 * (top five), Personal records (hero for one, a list of three for more)
 * and Trained together (Together sessions only). A page with no data is
 * not shown. Under the pages: dots, then Workout details and Continue.
 * Share (top right on the canvas) needs a native build and lands later.
 */

import { ScreenShell } from "@/ui/components/ScreenShell";
import { HeaderIconButton } from "@/ui/components/foundation/HeaderBar";
import { useEffect, useRef, useState, type Ref } from "react";
import { Pressable, StyleSheet } from "react-native";
import Carousel, {
  type ICarouselInstance,
} from "react-native-reanimated-carousel";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { clearHomeIndicator } from "@/ui/components/foundation/clearHomeIndicator";
import { Text, View, type TamaguiElement } from "@tamagui/core";
import type {
  MuscleShare,
  SummaryPage,
  SummaryRecord,
  WorkoutSummaryModel,
} from "@/domain/services/workoutSummary";
import { summaryPages } from "@/domain/services/workoutSummary";
import { sessionDisplayName } from "@/domain/services/sessionService";
import { fixedNumber, type WeightUnit } from "@/shared/utils";
import {
  activityDistanceFromMeters,
  activityDistanceUnit,
} from "@/shared/utils/activityUnits";
import { IconMedal, IconShareUp, IconUser } from "@/ui/components/icons";
import { PLogoMark } from "@/ui/components/brand/PLogoMark";
import { MuscleMap } from "@/ui/components/summary/MuscleMap";
import { usePalette } from "@/ui/theme/ColourMode";
import { tint } from "@/ui/theme/tint";
import {
  RECORD_LABEL,
  connectionText,
  listNames,
  minutes,
  recordText,
  recordValue,
  shortDate,
  summaryShareText,
  volumeText,
  type SummaryConnection,
} from "./summaryFormat";
import {
  useTogetherToneColours,
  TOGETHER_PARTNER_TONES,
} from "./TogetherAthleteAvatar";
import { TogetherBtn } from "./TogetherBtn";
import {
  getDifficultyMessage,
  useDifficultyColours,
} from "./WorkoutRatingPresenter";
import { useT } from "@/ui/hooks/useT";
import { carouselPan } from "@/ui/components/carouselPan";

export type SummaryTogether = {
  /** The athlete's own name, for their face; "" when unknown. */
  self: string;
  /** Everyone else in the session, in seat order. */
  names: readonly string[];
  connection: SummaryConnection;
};

export type SessionSummaryPresenterProps = {
  model: WorkoutSummaryModel;
  muscles: MuscleShare;
  /** Server records only; empty until the response lands. */
  records: readonly SummaryRecord[];
  workoutsThisMonth: number | null;
  /** The 1–10 effort from the rating screen. */
  rating: number | null;
  weightUnit?: WeightUnit;
  together?: SummaryTogether | null;
  /** The athlete's own photo, for their face on Trained together. */
  ownAvatarUrl?: string | null;
  initialPage?: number;
  onDetails(): void;
  /**
   * The finish flow's Continue. Omitted when the carousel is opened from
   * History (Y2b): there the only exit is Close (×), Workout details fills
   * the row and `title` names the workout in the top bar.
   */
  onContinue?: () => void;
  onClose(): void;
  /** Y2b: the workout's name, centred in the top bar. */
  title?: string;
  /** Shares the page on screen; the text comes from `summaryShareText`. */
  onShare(text: string): void;
  /**
   * The page area, for the container to capture as the shared image
   * (PER-99). Its solid `$bg` matches the screen, so the picture is opaque.
   */
  shareTarget?: Ref<TamaguiElement>;
};

const PAGE_TITLE = {
  totals: "train:sessionSummary.page.totals",
  muscles: "train:sessionSummary.page.muscles",
  exercises: "train:sessionSummary.page.exercises",
  volume: "train:sessionSummary.page.volume",
  records: "train:sessionSummary.page.records",
  together: "train:sessionSummary.page.together",
} as const satisfies Record<SummaryPage, string>;

const MAX_EXERCISES = 6;
const MAX_VOLUME = 5;
const MAX_RECORDS = 3;

export function SessionSummaryPresenter(p: SessionSummaryPresenterProps) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const pages = summaryPages({
    muscles: p.muscles,
    model: p.model,
    records: p.records,
    together: !!p.together?.names.length,
  });
  // The page on screen is kept by kind, not position: the server's records
  // land after the pages first draw and insert a page before Together.
  const [selected, setSelected] = useState<SummaryPage>(
    () => pages[Math.min(p.initialPage ?? 0, pages.length - 1)]!,
  );
  const [size, setSize] = useState<{ width: number; height: number } | null>(
    null,
  );
  const carousel = useRef<ICarouselInstance>(null);
  const current = Math.max(0, pages.indexOf(selected));
  const pagesKey = pages.join();
  const drawn = useRef(pagesKey);
  useEffect(() => {
    if (drawn.current === pagesKey) return;
    drawn.current = pagesKey;
    carousel.current?.scrollTo({ index: current, animated: false });
  }, [pagesKey, current]);
  const go = (i: number) => {
    setSelected(pages[i]!);
    carousel.current?.scrollTo({ index: i, animated: true });
  };
  // A swipe that pages the carousel also ends as a tap on the page under the
  // finger: the summary is a native modal, outside the gesture root, so the
  // pan cannot cancel the page's press. Without this, a swipe back was
  // followed by the tap's "next page" and the pager went forward instead.
  const swiped = useRef(false);
  const unit = p.weightUnit ?? "kg";

  const page = (kind: SummaryPage, i: number) => (
    <Pressable
      onPressIn={() => {
        swiped.current = false;
      }}
      onPress={() => {
        if (!swiped.current) go((i + 1) % pages.length);
      }}
      accessibilityRole="button"
      accessibilityLabel={t("train:sessionSummary.pageSpoken", {
        title: t(PAGE_TITLE[kind]),
        page: i + 1,
        total: pages.length,
      })}
      accessibilityHint={t("train:sessionSummary.swipeHint")}
      style={styles.page}
      testID={`summary-page-${kind}`}
    >
      {kind === "totals" ? (
        <Totals {...p} unit={unit} />
      ) : kind === "muscles" ? (
        <Muscles muscles={p.muscles} />
      ) : kind === "exercises" ? (
        <Exercises model={p.model} onDetails={p.onDetails} />
      ) : kind === "volume" ? (
        <Volume model={p.model} unit={unit} onDetails={p.onDetails} />
      ) : kind === "records" ? (
        <Records records={p.records} unit={unit} onDetails={p.onDetails} />
      ) : (
        <Together
          model={p.model}
          together={p.together!}
          ownAvatarUrl={p.ownAvatarUrl}
        />
      )}
    </Pressable>
  );

  return (
    <ScreenShell
      template="sheet"
      card
      title={p.title}
      onClose={p.onClose}
      closeLabel={t("train:sessionSummary.close")}
      closeTestID="session-summary-close"
      action={
        <HeaderIconButton
          icon={IconShareUp}
          label={t("train:sessionSummary.sharePage")}
          onPress={() =>
            p.onShare(
              summaryShareText(pages[current]!, {
                model: p.model,
                muscles: p.muscles,
                records: p.records,
                rating: p.rating,
                together: p.together,
                unit,
              }),
            )
          }
          testID="session-summary-share"
        />
      }
      testID="session-summary-screen"
    >
      <View
        ref={p.shareTarget}
        collapsable={false}
        backgroundColor="$bg"
        flex={1}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          if (width && height) setSize({ width, height });
        }}
        testID="summary-pages"
      >
        {size && (
          <Carousel
            ref={carousel}
            width={size.width}
            height={size.height}
            data={pages}
            loop={false}
            defaultIndex={current}
            onSnapToItem={(i) => setSelected(pages[i]!)}
            onScrollStart={() => {
              swiped.current = true;
            }}
            // Once the swipe settles (after its release press was skipped),
            // clear it: an accessibility activation calls onPress without an
            // onPressIn, so the flag would otherwise block every later page
            // turn for a TalkBack user who swiped (#522).
            onScrollEnd={() => {
              swiped.current = false;
            }}
            onConfigurePanGesture={(g) => {
              // Sideways only: a vertical drag never moves the pages.
              carouselPan(g).activeOffsetX([-10, 10]);
            }}
            renderItem={({ item, index: i }) => page(item, i)}
          />
        )}
      </View>
      <View
        paddingTop={14}
        paddingHorizontal={20}
        // Clear the home indicator (safe-area audit, Brad 15 Dec).
        paddingBottom={clearHomeIndicator(30, insets.bottom)}
        gap={16}
        testID="summary-footer"
      >
        <View
          flexDirection="row"
          justifyContent="center"
          accessibilityRole="tablist"
          accessibilityLabel={t("train:sessionSummary.pages")}
        >
          {pages.map((kind, i) => (
            <Pressable
              key={kind}
              onPress={() => go(i)}
              accessibilityRole="tab"
              accessibilityLabel={t(PAGE_TITLE[kind])}
              accessibilityState={{ selected: i === current }}
              style={styles.dotHit}
              testID={`summary-dot-${kind}`}
            >
              <View
                height={8}
                width={i === current ? 24 : 8}
                borderRadius={999}
                backgroundColor={i === current ? "$text" : "$surface5"}
              />
            </Pressable>
          ))}
        </View>
        <View flexDirection="row" gap={10}>
          <View flex={1}>
            <OutlineBtn onPress={p.onDetails} testID="summary-details">
              {t("train:sessionSummary.details")}
            </OutlineBtn>
          </View>
          {p.onContinue && (
            <View flex={1}>
              <TogetherBtn onPress={p.onContinue} testID="summary-continue">
                {t("train:sessionSummary.continue")}
              </TogetherBtn>
            </View>
          )}
        </View>
      </View>
    </ScreenShell>
  );
}

/** Canvas `.btn.outline` on the summary: a hairline, not the primary ring. */
function OutlineBtn(p: { children: string; onPress(): void; testID?: string }) {
  return (
    <Pressable onPress={p.onPress} accessibilityRole="button" testID={p.testID}>
      <View
        height={52}
        borderRadius={14}
        borderWidth={1}
        borderColor="$border3"
        alignItems="center"
        justifyContent="center"
      >
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={15}
          lineHeight={18}
          color="$text"
        >
          {p.children}
        </Text>
      </View>
    </Pressable>
  );
}

/** Canvas `.brand`: the P mark and "Persistence", centred on every page. */
function Brand() {
  const t = useT();
  return (
    <View
      flexDirection="row"
      alignItems="center"
      justifyContent="center"
      gap={6}
      alignSelf="stretch"
    >
      <PLogoMark size={16} />
      <Text
        fontFamily="$display"
        fontWeight="600"
        fontSize={13}
        lineHeight={16}
        color="$text2"
      >
        {t("brand")}
      </Text>
    </View>
  );
}

/** Canvas `.trk`: wide-tracked uppercase line. */
function Track(p: {
  children: string;
  marginTop: number;
  gold?: boolean;
  left?: boolean;
}) {
  return (
    <Text
      marginTop={p.marginTop}
      fontFamily="$display"
      fontWeight="600"
      fontSize={12}
      lineHeight={16}
      letterSpacing={3.2}
      textTransform="uppercase"
      textAlign={p.left ? "left" : "center"}
      color={p.gold ? "$goldText" : "$text2"}
    >
      {p.children}
    </Text>
  );
}

/** Canvas `.big` + `.unit`. */
function Big(p: {
  value: string;
  unit: string;
  gold?: boolean;
  marginTop: number;
}) {
  const { color, pick } = usePalette();
  return (
    <View
      flexDirection="row"
      alignItems="baseline"
      justifyContent="center"
      gap={8}
      marginTop={p.marginTop}
    >
      <Text
        fontFamily="$mono"
        fontWeight="700"
        fontSize={84}
        lineHeight={88}
        letterSpacing={-4}
        color={p.gold ? "$goldText" : "$text"}
        style={
          p.gold
            ? {
                textShadowColor: pick(tint(color.$gold, 0.3), "transparent"),
                textShadowRadius: 28,
              }
            : undefined
        }
      >
        {p.value}
      </Text>
      {!!p.unit && (
        <Text
          fontFamily="$mono"
          fontWeight="500"
          fontSize={22}
          lineHeight={26}
          color={p.gold ? "$goldText" : "$text3"}
        >
          {p.unit}
        </Text>
      )}
    </View>
  );
}

/** Canvas `.trio`: three centred figures. */
function Trio(p: {
  items: { value: string; label: string }[];
  marginTop: number;
}) {
  return (
    <View flexDirection="row" alignSelf="stretch" marginTop={p.marginTop}>
      {p.items.map((item) => (
        <View key={item.label} flex={1} alignItems="center" gap={4}>
          <Text
            fontFamily="$mono"
            fontWeight="700"
            fontSize={26}
            lineHeight={30}
            color="$text"
          >
            {item.value}
          </Text>
          <Text
            fontFamily="$body"
            fontSize={13}
            lineHeight={18}
            color="$text3"
            textAlign="center"
          >
            {item.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Canvas `.more`: the rest live in Workout details. */
function More(p: { count: number; onPress(): void }) {
  const t = useT();
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="link"
      hitSlop={{ top: 13, bottom: 13 }}
      style={{ marginTop: 12, alignSelf: "flex-start" }}
    >
      <Text
        fontFamily="$body"
        fontWeight="500"
        fontSize={13}
        lineHeight={18}
        color="$primaryText"
      >
        {t("train:sessionSummary.more", { number: p.count })}
      </Text>
    </Pressable>
  );
}

function Totals(p: SessionSummaryPresenterProps & { unit: WeightUnit }) {
  const { pick } = usePalette();
  const difficulty = useDifficultyColours();
  const t = useT();
  const m = p.model;
  const units = p.unit === "lb" ? "imperial" : "metric";
  const cardio = m.volumeKg === 0 && m.distanceMeters > 0;
  const big = cardio
    ? {
        value: fixedNumber(
          activityDistanceFromMeters(m.distanceMeters, units),
          1,
        ),
        unit: activityDistanceUnit(units),
      }
    : { value: volumeText(m.volumeKg, p.unit), unit: p.unit };
  const effort = p.rating != null ? difficulty(p.rating) : null;
  return (
    <>
      <Brand />
      <Text
        marginTop={26}
        fontFamily="$display"
        fontWeight="700"
        fontSize={26}
        lineHeight={32}
        letterSpacing={-0.5}
        color="$text"
        textAlign="center"
      >
        {t("train:sessionSummary.complete")}
      </Text>
      <Track
        marginTop={10}
      >{`${sessionDisplayName(m.name)} · ${shortDate(m.startedAt)}`}</Track>
      <Big marginTop={30} value={big.value} unit={big.unit} />
      <Trio
        marginTop={30}
        items={[
          { value: String(m.sets), label: t("train:sessionSummary.sets") },
          { value: String(m.reps), label: t("train:sessionSummary.reps") },
          {
            value: minutes(m.durationSeconds),
            label: t("train:sessionSummary.duration"),
          },
        ]}
      />
      {p.rating != null && effort && (
        <View
          marginTop={30}
          paddingVertical={8}
          paddingHorizontal={14}
          borderRadius={999}
          borderWidth={1}
          style={{
            borderColor: tint(effort.line, 0.45),
            backgroundColor: tint(effort.fill, pick(0.08, 0.14)),
          }}
          testID="summary-effort"
        >
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={13}
            lineHeight={18}
            style={{ color: effort.text }}
          >
            {t("train:sessionSummary.effort", {
              rating: p.rating,
              message: getDifficultyMessage(p.rating),
            })}
          </Text>
        </View>
      )}
      {p.workoutsThisMonth != null && (
        <Text
          marginTop={18}
          fontFamily="$body"
          fontSize={13}
          lineHeight={18}
          color="$text3"
        >
          {t("train:sessionSummary.thisMonth", {
            count: p.workoutsThisMonth,
          })}
        </Text>
      )}
    </>
  );
}

function Muscles({ muscles }: { muscles: MuscleShare }) {
  const t = useT();
  return (
    <>
      <Brand />
      <Track marginTop={22}>{t("train:sessionSummary.page.muscles")}</Track>
      <View marginTop={22}>
        <MuscleMap muscles={muscles} />
      </View>
      <Trio
        marginTop={24}
        items={muscles.top.map((m) => {
          const muscle = t(`reference:muscle.${m.muscle}`);
          return {
            value: t("train:session.percent", { share: m.share }),
            label: m.sets
              ? t("train:sessionSummary.muscleSets", {
                  muscle,
                  count: m.sets,
                })
              : muscle,
          };
        })}
      />
    </>
  );
}

function Exercises(p: { model: WorkoutSummaryModel; onDetails(): void }) {
  const rows = p.model.exercises.slice(0, MAX_EXERCISES);
  const rest = p.model.exercises.length - rows.length;
  return (
    <View alignSelf="stretch">
      <Brand />
      <Text
        marginTop={22}
        fontFamily="$display"
        fontWeight="800"
        fontSize={40}
        lineHeight={46}
        letterSpacing={-1.2}
        color="$text"
        numberOfLines={2}
      >
        {sessionDisplayName(p.model.name)}
      </Text>
      <Track left marginTop={8}>
        {`${shortDate(p.model.startedAt)} · ${minutes(p.model.durationSeconds)}`}
      </Track>
      <View
        height={1}
        backgroundColor="$border3"
        marginTop={22}
        marginBottom={8}
      />
      {rows.map((e, i) => (
        <View
          key={e.id}
          flexDirection="row"
          alignItems="baseline"
          paddingVertical={8}
        >
          <Text
            width={34}
            fontFamily="$mono"
            fontWeight="600"
            fontSize={13}
            lineHeight={18}
            color="$text3"
          >
            {String(i + 1).padStart(2, "0")}
          </Text>
          <Text
            flex={1}
            fontFamily="$display"
            fontWeight="600"
            fontSize={17}
            lineHeight={22}
            color="$text"
            numberOfLines={1}
          >
            {e.name}
          </Text>
          <Text
            marginLeft={8}
            fontFamily="$mono"
            fontWeight="500"
            fontSize={15}
            lineHeight={20}
            color="$text"
          >
            {e.setsLabel}
          </Text>
        </View>
      ))}
      {rest > 0 && <More count={rest} onPress={p.onDetails} />}
    </View>
  );
}

function Volume(p: {
  model: WorkoutSummaryModel;
  unit: WeightUnit;
  onDetails(): void;
}) {
  const t = useT();
  const rows = p.model.volume.slice(0, MAX_VOLUME);
  const max = rows[0]?.volumeKg ?? 1;
  const rest = p.model.volume.length - rows.length;
  return (
    <View alignSelf="stretch">
      <Brand />
      <Track left marginTop={24}>
        {t("train:sessionSummary.page.volume")}
      </Track>
      {rows.map((v) => (
        <View key={v.id}>
          <View
            flexDirection="row"
            justifyContent="space-between"
            alignItems="baseline"
            marginTop={18}
          >
            <Text
              flex={1}
              fontFamily="$display"
              fontWeight="600"
              fontSize={16}
              lineHeight={22}
              color="$text"
              numberOfLines={1}
            >
              {v.name}
            </Text>
            <Text
              marginLeft={8}
              fontFamily="$mono"
              fontWeight="700"
              fontSize={15}
              lineHeight={20}
              color="$text"
            >
              {`${volumeText(v.volumeKg, p.unit)} ${p.unit}`}
            </Text>
          </View>
          <View
            height={8}
            borderRadius={999}
            backgroundColor="$surface3"
            marginTop={8}
            overflow="hidden"
          >
            <View
              height={8}
              borderRadius={999}
              backgroundColor="$text"
              width={`${Math.round((v.volumeKg / max) * 100)}%`}
            />
          </View>
        </View>
      ))}
      {rest > 0 && <More count={rest} onPress={p.onDetails} />}
    </View>
  );
}

function Records(p: {
  records: readonly SummaryRecord[];
  unit: WeightUnit;
  onDetails(): void;
}) {
  const { color } = usePalette();
  const t = useT();
  const recordLine = (r: SummaryRecord) =>
    r.previousValue != null
      ? t("train:sessionSummary.was", {
          record: RECORD_LABEL[r.recordType],
          value: recordText(r, r.previousValue, p.unit),
        })
      : RECORD_LABEL[r.recordType];
  if (p.records.length === 1) {
    const r = p.records[0]!;
    const v = recordValue(r.recordType, r.newValue, p.unit);
    return (
      <>
        <Brand />
        <Track gold marginTop={40}>
          {t("train:sessionSummary.newRecord")}
        </Track>
        <Text
          marginTop={14}
          fontFamily="$display"
          fontWeight="700"
          fontSize={24}
          lineHeight={30}
          color="$text"
          textAlign="center"
        >
          {r.exerciseName}
        </Text>
        <Big gold marginTop={12} value={v.value} unit={v.unit} />
        <Text
          marginTop={10}
          fontFamily="$body"
          fontSize={14}
          lineHeight={20}
          color="$text3"
          textAlign="center"
        >
          {recordLine(r)}
        </Text>
      </>
    );
  }
  const rows = p.records.slice(0, MAX_RECORDS);
  const rest = p.records.length - rows.length;
  return (
    <View alignSelf="stretch">
      <Brand />
      <Track left gold marginTop={28}>
        {t("train:sessionSummary.newRecords", { count: p.records.length })}
      </Track>
      <View marginTop={18}>
        {rows.map((r) => (
          <View
            key={`${r.exerciseId}:${r.recordType}`}
            flexDirection="row"
            alignItems="center"
            gap={12}
            paddingVertical={14}
            borderBottomWidth={1}
            borderColor="$border2"
          >
            <IconMedal size={22} color={color.$goldText} />
            <View flex={1} gap={2}>
              <Text
                fontFamily="$display"
                fontWeight="600"
                fontSize={17}
                lineHeight={22}
                color="$text"
                numberOfLines={1}
              >
                {r.exerciseName}
              </Text>
              <Text
                fontFamily="$body"
                fontSize={13}
                lineHeight={18}
                color="$text3"
              >
                {recordLine(r)}
              </Text>
            </View>
            <Text
              fontFamily="$mono"
              fontWeight="700"
              fontSize={24}
              lineHeight={28}
              color="$goldText"
            >
              {recordText(r, r.newValue, p.unit)}
            </Text>
          </View>
        ))}
      </View>
      {rest > 0 && <More count={rest} onPress={p.onDetails} />}
    </View>
  );
}

function Together(p: {
  model: WorkoutSummaryModel;
  together: SummaryTogether;
  ownAvatarUrl?: string | null;
}) {
  const { color } = usePalette();
  const tones = useTogetherToneColours();
  const t = useT();
  const [failed, setFailed] = useState<string | null>(null);
  // Partners stay as initials: the page says only names are shared.
  const photo =
    p.ownAvatarUrl && p.ownAvatarUrl !== failed ? p.ownAvatarUrl : null;
  const faces: {
    name: string;
    line: string;
    text: string;
    photo?: string | null;
  }[] = [
    {
      name: p.together.self,
      line: color.$primaryLine,
      text: color.$primaryText,
      photo,
    },
    ...p.together.names.map((name, i) => {
      const tone = TOGETHER_PARTNER_TONES[i % TOGETHER_PARTNER_TONES.length]!;
      return { name, line: tones.line[tone], text: tones.text[tone] };
    }),
  ];
  return (
    <>
      <Brand />
      <Track marginTop={40}>{t("train:sessionSummary.page.together")}</Track>
      <View flexDirection="row" justifyContent="center" marginTop={26}>
        {faces.map((f, i) => (
          <View
            key={`${f.name}:${i}`}
            marginLeft={i ? -12 : 0}
            padding={4}
            borderRadius={999}
            backgroundColor="$bg"
          >
            <View
              width={68}
              height={68}
              borderRadius={999}
              borderWidth={2.5}
              backgroundColor="$bg"
              alignItems="center"
              justifyContent="center"
              style={{ borderColor: f.line }}
              overflow={f.photo ? "hidden" : undefined}
            >
              {f.photo ? (
                <Image
                  source={{ uri: f.photo }}
                  style={{ width: 68, height: 68 }}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  onError={() => setFailed(f.photo!)}
                />
              ) : f.name.trim() ? (
                <Text
                  fontFamily="$display"
                  fontWeight="600"
                  fontSize={22}
                  style={{ color: f.text }}
                >
                  {f.name.trim().charAt(0).toUpperCase()}
                </Text>
              ) : (
                <IconUser
                  size={30}
                  color={color.$text3}
                  strokeWidth={1.75}
                  testID="together-avatar-icon"
                />
              )}
            </View>
          </View>
        ))}
      </View>
      <Text
        marginTop={22}
        fontFamily="$display"
        fontWeight="700"
        fontSize={24}
        lineHeight={30}
        color="$text"
        textAlign="center"
      >
        {t("train:sessionSummary.with", {
          names: listNames(p.together.names),
        })}
      </Text>
      <Track marginTop={12}>
        {`${sessionDisplayName(p.model.name)} · ${connectionText(p.together.connection)} · ${minutes(p.model.durationSeconds)}`}
      </Track>
      <Text
        marginTop={18}
        maxWidth={280}
        fontFamily="$body"
        fontSize={13}
        lineHeight={19}
        color="$text3"
        textAlign="center"
      >
        {t("train:sessionSummary.ownWorkouts")}
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 32,
  },
  dotHit: {
    height: 44,
    paddingHorizontal: 3,
    justifyContent: "center",
  },
});
