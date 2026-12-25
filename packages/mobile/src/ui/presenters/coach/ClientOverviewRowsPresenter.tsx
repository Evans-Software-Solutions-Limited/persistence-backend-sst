import { useState, type ReactNode } from "react";
import { Pressable } from "react-native";
import Svg, {
  Circle,
  Line,
  Path,
  Rect,
  Text as SvgText,
} from "react-native-svg";
import { Text, View } from "@tamagui/core";
import {
  IconApple,
  IconDumbbell,
  IconFlag,
  IconMessage,
  IconUserPlus,
} from "@/ui/components/icons";
import {
  nutritionBars,
  nutritionHeading,
  plansLabel,
  SPARK,
  type PlanLineView,
  type SoFarItem,
  type WeightView,
} from "@/domain/services/coachClientOverview.service";
import type { CalorieAdherence } from "@/domain/models/adherence";
import type { ClientDetailNote } from "@/domain/models/clientDetail";
import { ListRow } from "@/ui/presenters/coachForms/kit";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * PER-190: the coach's iPhone client Overview pieces the canvas draws
 * (C3b, C3c, C10n): the plan line, the four quick actions, the short rows
 * (Nutrition, Weight) and the first week's "So far". Pure.
 */

/** The canvas `.act` pill: violet hairline, violet tint. */
export function ActPill(p: {
  label: string;
  icon?: ReactNode;
  height?: number;
  onPress: () => void;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const { edge } = usePalette();
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={p.accessibilityLabel ?? p.label}
      testID={p.testID}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <View
        height={p.height ?? 36}
        paddingHorizontal={14}
        borderRadius={9999}
        borderWidth={1}
        borderColor={edge("accentTrainer", 0.45)}
        backgroundColor="$accentTrainerDim"
        flexDirection="row"
        alignItems="center"
        gap={6}
      >
        {p.icon}
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={13}
          color="$accentTrainerBright"
        >
          {p.label}
        </Text>
      </View>
    </Pressable>
  );
}

/** C3b: green dot, the live programme, its week and the other plans. */
export function PlanLine(p: {
  view: PlanLineView;
  /** "2 plans" opens the Training tab. */
  onOpenPlans: () => void;
  /** With no programme, the pill assigns one. */
  onAssignProgramme: () => void;
}) {
  const t = useT();
  const v = p.view;
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={10}
      paddingVertical={12}
      borderBottomWidth={1}
      borderBottomColor="$border2"
      testID="client-plan-line"
    >
      <View
        width={6}
        height={6}
        borderRadius={9999}
        backgroundColor={v.name ? "$successLine" : "$text4"}
      />
      <View flex={1} minWidth={0}>
        {v.name ? (
          <Text
            fontFamily="$body"
            fontWeight="700"
            fontSize={16}
            lineHeight={21}
            color="$text"
            numberOfLines={1}
            testID="client-plan-line-name"
          >
            {v.name}
          </Text>
        ) : null}
        <Text
          fontFamily="$body"
          fontSize={11.5}
          color="$text3"
          numberOfLines={1}
          testID="client-plan-line-sub"
        >
          {v.sub}
        </Text>
      </View>
      {v.count > 0 ? (
        <ActPill
          label={plansLabel(v.count)}
          height={34}
          onPress={p.onOpenPlans}
          accessibilityLabel={t("coach:overview.openPlans", {
            plans: plansLabel(v.count),
          })}
          testID="client-plan-line-plans"
        />
      ) : (
        <ActPill
          label={t("coach:overview.assignPlan")}
          height={34}
          onPress={p.onAssignProgramme}
          accessibilityLabel={t("coach:overview.assignProgramme")}
          testID="client-plan-line-assign"
        />
      )}
    </View>
  );
}

type QuickAction = {
  key: string;
  label: string;
  icon: ReactNode;
  onPress: () => void;
};

/** C3b: Assign, Macros, Goals and Brief, each with its own icon and tone. */
export function QuickActionsRow(p: {
  onAssignWorkout: () => void;
  onEditTargets: () => void;
  onAssignGoal: () => void;
  onSendBrief: () => void;
}) {
  const { color } = usePalette();
  const t = useT();
  const actions: QuickAction[] = [
    {
      key: "assign",
      label: t("coach:overview.assign"),
      icon: <IconDumbbell size={16} color={color.$primaryText} />,
      onPress: p.onAssignWorkout,
    },
    {
      key: "macros",
      label: t("coach:overview.macros"),
      icon: <IconApple size={16} color={color.$goldText} />,
      onPress: p.onEditTargets,
    },
    {
      key: "goals",
      label: t("coach:overview.goals"),
      icon: <IconFlag size={16} color={color.$accentTrainerText} />,
      onPress: p.onAssignGoal,
    },
    {
      key: "brief",
      label: t("coach:overview.brief"),
      icon: <IconMessage size={16} color={color.$emberText} />,
      onPress: p.onSendBrief,
    },
  ];
  return (
    <View flexDirection="row" gap={8} testID="client-detail-quick-actions">
      {actions.map((a) => (
        <Pressable
          key={a.key}
          onPress={a.onPress}
          accessibilityRole="button"
          accessibilityLabel={a.label}
          testID={`quick-action-${a.key}`}
          style={({ pressed }) => ({
            flex: 1,
            minWidth: 0,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <View
            height={48}
            borderRadius={14}
            backgroundColor="$surface"
            borderWidth={1}
            borderColor="$border"
            flexDirection="row"
            alignItems="center"
            justifyContent="center"
            gap={6}
            testID={`quick-action-${a.key}-tile`}
          >
            {a.icon}
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={12}
              color="$text"
              numberOfLines={1}
            >
              {a.label}
            </Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

/** A C3c short row: the `.eb` eyebrow, one violet link, then the body. */
export function OverviewRow(p: {
  id: string;
  title: string;
  link?: { label: string; onPress: () => void };
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View testID={`section-${p.id}`}>
      <View flexDirection="row" alignItems="baseline" gap={8} marginBottom={8}>
        <Text
          flex={1}
          fontFamily="$body"
          fontWeight="600"
          fontSize={11}
          lineHeight={14}
          letterSpacing={2.6}
          textTransform="uppercase"
          color="$text3"
          accessibilityRole="header"
          testID={`section-${p.id}-title`}
        >
          {p.title}
        </Text>
        {p.badge}
        {p.link ? (
          <Pressable
            onPress={p.link.onPress}
            accessibilityRole="link"
            hitSlop={12}
            testID={`section-${p.id}-link`}
          >
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={12.5}
              color="$accentTrainerText"
            >
              {p.link.label}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {p.children}
    </View>
  );
}

function Muted(p: { children: ReactNode; testID: string }) {
  return (
    <Text
      fontFamily="$body"
      fontSize={13}
      lineHeight={18}
      color="$text3"
      testID={p.testID}
    >
      {p.children}
    </Text>
  );
}

const CHART = { width: 362, height: 80, base: 66 } as const;

/**
 * C3c Nutrition: each day's calories against that day's own target, cyan
 * when within 10%, amber when over or under, with the target as a violet
 * tick. Calories only: never blended with training.
 */
export function NutritionRow(p: {
  calories: Pick<
    CalorieAdherence,
    "daysOnTarget" | "daysCounted" | "perDay"
  > | null;
  clientFirst: string;
  onOpenNutrition: () => void;
}) {
  const { color } = usePalette();
  const t = useT();
  const c = p.calories;
  const bars = c?.perDay?.length ? nutritionBars(c.perDay) : [];
  const step = CHART.width / Math.max(bars.length, 1);
  const plot = CHART.base - 13;
  return (
    <OverviewRow
      id="nutrition"
      title={c ? nutritionHeading(c) : t("coach:overview.nutrition")}
      link={{
        label: t("coach:overview.plansLink"),
        onPress: p.onOpenNutrition,
      }}
    >
      {bars.length === 0 ? (
        <Muted testID="section-nutrition-empty">
          {c
            ? t("coach:overview.noCalories", { name: p.clientFirst })
            : t("coach:overview.notTracked", { name: p.clientFirst })}
        </Muted>
      ) : (
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={bars.map((b) => b.label).join("; ")}
          testID="section-nutrition-chart"
        >
          <Svg
            width="100%"
            height={CHART.height}
            viewBox={`0 0 ${CHART.width} ${CHART.height}`}
          >
            {bars.map((b, i) => {
              const cx = step * i + step / 2;
              const h = b.height * plot;
              const targetY =
                b.target != null ? CHART.base - b.target * plot : null;
              return [
                b.tone !== "none" && h > 0 ? (
                  <Rect
                    key={`${b.date}-bar`}
                    testID={`nutrition-bar-${b.date}-${b.tone}`}
                    x={cx - 14.5}
                    y={CHART.base - h}
                    width={29}
                    height={h}
                    rx={3}
                    fill={
                      b.tone === "on" ? color.$primaryLine : color.$warningLine
                    }
                    fillOpacity={0.88}
                  />
                ) : null,
                targetY != null ? (
                  <Line
                    key={`${b.date}-target`}
                    x1={cx - 17.5}
                    x2={cx + 17.5}
                    y1={targetY}
                    y2={targetY}
                    stroke={color.$accentTrainerLine}
                    strokeWidth={2}
                  />
                ) : null,
                <SvgText
                  key={`${b.date}-day`}
                  x={cx}
                  y={78}
                  textAnchor="middle"
                  fontSize={9.5}
                  fill={color.$text3}
                >
                  {b.letter}
                </SvgText>,
              ];
            })}
          </Svg>
        </View>
      )}
    </OverviewRow>
  );
}

/** C3c Weight: the latest weigh-in and change, the line and its target. */
export function WeightRow(p: {
  view: WeightView;
  clientFirst: string;
  onOpenBody: () => void;
  /** Log a weigh-in on the client's behalf (the Log weight screen). */
  onLog?: () => void;
}) {
  const { color } = usePalette();
  const t = useT();
  const s = p.view.spark;
  return (
    <OverviewRow
      id="weight"
      title={p.view.heading}
      link={{ label: t("coach:overview.body"), onPress: p.onOpenBody }}
      badge={
        p.onLog ? (
          <Pressable
            onPress={p.onLog}
            accessibilityRole="button"
            accessibilityLabel={t("coach:overview.logWeight", {
              name: p.clientFirst,
            })}
            hitSlop={12}
            testID="section-weight-log"
          >
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={12.5}
              color="$accentTrainerText"
            >
              {t("coach:overview.log")}
            </Text>
          </Pressable>
        ) : undefined
      }
    >
      {s ? (
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={s.label}
          testID="section-weight-chart"
        >
          <Svg
            width="100%"
            height={SPARK.height}
            viewBox={`0 0 ${SPARK.width} ${SPARK.height}`}
          >
            {s.targetY != null ? (
              <>
                <Line
                  x1={0}
                  x2={SPARK.width}
                  y1={s.targetY}
                  y2={s.targetY}
                  stroke={color.$accentTrainerLine}
                  strokeDasharray="3 3"
                  testID="section-weight-target"
                />
                <SvgText
                  x={SPARK.width - 2}
                  y={Math.max(s.targetY - 4, 8)}
                  textAnchor="end"
                  fontSize={9.5}
                  fill={color.$accentTrainerBright}
                >
                  {s.targetLabel}
                </SvgText>
              </>
            ) : null}
            <Path
              d={s.path}
              fill="none"
              stroke={color.$primaryLine}
              strokeWidth={2}
              strokeLinejoin="round"
            />
            <Circle
              cx={s.last.x}
              cy={s.last.y}
              r={4}
              fill={color.$primaryLine}
            />
            <SvgText x={4} y={76} fontSize={9.5} fill={color.$text3}>
              {s.from}
            </SvgText>
            <SvgText
              x={SPARK.width - 4}
              y={76}
              textAnchor="end"
              fontSize={9.5}
              fill={color.$text3}
            >
              {s.to}
            </SvgText>
          </Svg>
        </View>
      ) : (
        <Muted testID="section-weight-empty">
          {p.view.heading === t("coach:body.weight")
            ? t("coach:overview.noWeight", { name: p.clientFirst })
            : t("coach:overview.oneWeight", { name: p.clientFirst })}
        </Muted>
      )}
    </OverviewRow>
  );
}

/** C10n "So far": what the client has done in their first week. */
export function SoFarSection(p: {
  items: SoFarItem[] | null;
  clientFirst: string;
  onOpenForm: () => void;
  onOpenWorkout: () => void;
}) {
  const { color } = usePalette();
  const t = useT();
  return (
    <View
      borderTopWidth={1}
      borderTopColor="$border"
      paddingTop={12}
      testID="section-so-far"
    >
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={15}
        color="$text"
        accessibilityRole="header"
      >
        {t("coach:overview.soFar")}
      </Text>
      {p.items === null ? (
        <View marginTop={8}>
          <Muted testID="section-so-far-loading">{t("loadingEllipsis")}</Muted>
        </View>
      ) : p.items.length === 0 ? (
        <View marginTop={8}>
          <Muted testID="section-so-far-empty">
            {t("coach:overview.nothing", { name: p.clientFirst })}
          </Muted>
        </View>
      ) : (
        p.items.map((item) => (
          <ListRow
            key={item.key}
            title={item.title}
            subtitle={item.sub}
            leading={
              item.kind === "form" ? (
                <IconUserPlus size={18} color={color.$accentTrainerText} />
              ) : (
                <IconDumbbell size={18} color={color.$accentTrainerText} />
              )
            }
            onPress={item.kind === "form" ? p.onOpenForm : p.onOpenWorkout}
            testID={`so-far-${item.key}`}
          />
        ))
      )}
    </View>
  );
}

function NoteItem(p: {
  note: ClientDetailNote;
  onEdit: (note: ClientDetailNote) => void;
}) {
  const n = p.note;
  const t = useT();
  return (
    <Pressable
      onPress={() => p.onEdit(n)}
      accessibilityRole="button"
      accessibilityLabel={
        n.title
          ? t("coach:overview.editNoteNamed", { title: n.title })
          : t("coach:overview.editNote")
      }
      testID={`section-notes-${n.id}`}
    >
      {n.title ? (
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={14}
          color="$text"
          numberOfLines={1}
        >
          {n.title}
        </Text>
      ) : null}
      <Text
        fontFamily="$body"
        fontSize={13}
        lineHeight={18}
        color="$text2"
        numberOfLines={2}
      >
        {n.content}
      </Text>
    </Pressable>
  );
}

/**
 * The coach's private notes on the client: the latest note and "Add";
 * "N older notes" opens the whole list in place. Each note opens the note
 * sheet to edit or delete. Notes keep a way in on the Overview until the
 * C3.8 Notes tab.
 */
export function NotesRow(p: {
  notes: readonly ClientDetailNote[];
  onAdd: () => void;
  onEdit: (note: ClientDetailNote) => void;
}) {
  const t = useT();
  const [all, setAll] = useState(false);
  const more = p.notes.length - 1;
  const shown = all ? p.notes : p.notes.slice(0, 1);
  return (
    <OverviewRow
      id="notes"
      title={
        p.notes.length
          ? t("coach:overview.notesCount", { number: p.notes.length })
          : t("coach:calendar.notes")
      }
      link={{ label: t("coach:overview.add"), onPress: p.onAdd }}
    >
      {p.notes.length ? (
        <View gap={10}>
          {shown.map((n) => (
            <NoteItem key={n.id} note={n} onEdit={p.onEdit} />
          ))}
          {more > 0 ? (
            <Pressable
              onPress={() => setAll((a) => !a)}
              accessibilityRole="button"
              accessibilityState={{ expanded: all }}
              hitSlop={12}
              testID="section-notes-more"
            >
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={12.5}
                color="$accentTrainerText"
              >
                {all
                  ? t("coach:overview.latestOnly")
                  : t("coach:overview.olderNotes", { count: more })}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <Muted testID="section-notes-empty">
          {t("coach:overview.noNotes")}
        </Muted>
      )}
    </OverviewRow>
  );
}
