import { ScreenShell } from "@/ui/components/ScreenShell";
import { HeaderTextButton } from "@/ui/components/foundation/HeaderBar";
import { useState, type ReactNode } from "react";
import { Pressable } from "react-native";
import {
  clearFooter,
  KeyboardAwareScroll,
} from "@/ui/components/foundation/KeyboardAwareScroll";
import { KeyboardAvoider } from "@/ui/components/foundation/KeyboardAvoider";
import { Text, View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconClipboard, IconGrip, IconX } from "@/ui/components/icons";
import { ReorderableList } from "@/ui/components/workouts/ReorderableList";
import { ExerciseReorderHandle } from "@/ui/components/workouts/ExerciseReorderHandle";
import type {
  SetupItem,
  SetupMealPlan,
  SetupResource,
} from "@/domain/models/coachClientProfiles";
import type {
  CoachForm,
  FormSchedule,
  RuleFields,
} from "@/domain/models/coachForms";
import type {
  ProgramSummary,
  ProgramWorkoutEntry,
} from "@/domain/models/program";
import { questionCount } from "@/domain/services/coachForms.service";
import {
  formMeta,
  formatKcal,
  overrideFrom,
  planMeta,
  programmeMeta,
  renumber,
  resourceKind,
  ruleFor,
  targetNumbers,
  welcomeText,
} from "@/domain/services/coachClientProfiles.service";
import {
  FieldInput,
  FieldLabel,
  LinkButton,
  SegRow,
} from "@/ui/presenters/coachForms/kit";
import { RuleFieldsPresenter } from "@/ui/presenters/coachForms/RuleFieldsPresenter";
import {
  ErrorLine,
  LibraryPicker,
  PageSub,
  QuestionsToggle,
  SavesHint,
  UpdatedElsewhere,
} from "./kit";
import { useNumberText } from "@/ui/hooks/useNumberText";
import { useT } from "@/ui/hooks/useT";
import {
  weekdayLong,
  weekdaysLabel,
} from "@/domain/services/coachCalendar.service";
import { t } from "@persistence/i18n";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * C11l–r — one page per set-up section. "Set up" (back) saves, Cancel drops
 * the page's changes. Each body is pure: it takes the section's items and
 * reports a new list; the container's react-hook-form decides when that
 * becomes a save.
 */

export function SectionPage(p: {
  title: string;
  sub: string;
  backLabel: string;
  error: string | null;
  conflict: boolean;
  onBack: () => void;
  onCancel: () => void;
  onDismissConflict: () => void;
  children: ReactNode;
  testID: string;
}) {
  const t = useT();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoider style={{ flex: 1 }}>
      <ScreenShell
        template="pushed"
        title={p.title}
        onBack={p.onBack}
        backLabel={t("coach:plans.backTo", { name: p.backLabel })}
        backTestID="section-back"
        action={
          <HeaderTextButton
            label={t("cancel")}
            tone="quiet"
            onPress={p.onCancel}
            testID="section-cancel"
          />
        }
        testID={p.testID}
      >
        <KeyboardAwareScroll
          bottomOffset={clearFooter(36 + Math.max(insets.bottom, 16))}
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingTop: 12,
            paddingBottom: 24,
          }}
          keyboardShouldPersistTaps="handled"
        >
          <PageSub>{p.sub}</PageSub>
          {p.conflict ? (
            <UpdatedElsewhere
              onDismiss={p.onDismissConflict}
              testID="section-conflict"
            />
          ) : null}
          {p.children}
          {p.error ? (
            <ErrorLine testID="section-error">{p.error}</ErrorLine>
          ) : null}
        </KeyboardAwareScroll>
        <View paddingTop={8} paddingBottom={Math.max(insets.bottom, 16) + 8}>
          <SavesHint />
        </View>
      </ScreenShell>
    </KeyboardAvoider>
  );
}

type BodyBase = {
  items: SetupItem[];
  onChange: (items: SetupItem[]) => void;
  clientFirst: string;
};

const without = (items: SetupItem[], index: number) =>
  renumber(items.filter((_, i) => i !== index));

const withAdded = (items: SetupItem[], refId: string) =>
  renumber([...items, { refId, config: {}, sortOrder: items.length }]);

function RemoveButton(p: {
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const { color, pick } = usePalette();
  const t = useT();
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={t("coach:plans.remove", { name: p.label })}
      testID={p.testID}
      style={{
        width: 40,
        height: 40,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <IconX size={18} color={pick("#FCA5A5", color.$errorText)} />
    </Pressable>
  );
}

function Block(p: { children: ReactNode; testID?: string }) {
  return (
    <View
      borderTopWidth={1}
      borderTopColor="$border2"
      paddingTop={12}
      paddingBottom={6}
      testID={p.testID}
    >
      {p.children}
    </View>
  );
}

function BlockHead(p: {
  title: string;
  sub: string;
  leading?: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <View flexDirection="row" alignItems="center" gap={10}>
      {p.leading}
      <View flex={1} minWidth={0}>
        <Text fontFamily="$body" fontWeight="600" fontSize={15} color="$text">
          {p.title}
        </Text>
        <Text fontFamily="$body" fontSize={12.5} color="$text3">
          {p.sub}
        </Text>
      </View>
      {p.trailing}
    </View>
  );
}

// ── C11l Starter forms ───────────────────────────────────────────────────────

const REORDER_ROW = 56;

export function StarterFormsBody(
  p: BodyBase & { forms: readonly CoachForm[]; libraryLoading: boolean },
) {
  const { color } = usePalette();
  const t = useT();
  const [reordering, setReordering] = useState(false);
  const byId = new Map(p.forms.map((f) => [f.id, f]));
  const chosen = new Set(p.items.map((i) => i.refId));
  const available = p.forms.filter((f) => !chosen.has(f.id) && !f.archivedAt);
  const title = (item: SetupItem) =>
    byId.get(item.refId ?? "")?.title ?? t("coach:setup.form");
  const move = (index: number, delta: -1 | 1) => {
    const to = index + delta;
    if (to < 0 || to >= p.items.length) return;
    const next = [...p.items];
    const [moved] = next.splice(index, 1);
    next.splice(to, 0, moved!);
    p.onChange(renumber(next));
  };

  if (reordering) {
    return (
      <View testID="starter-reorder">
        <ReorderableList
          testID="starter-reorder-list"
          rowHeight={REORDER_ROW}
          data={p.items.map((item, i) => ({ id: item.refId ?? `i${i}`, item }))}
          onReorder={(_moved, _to, orderedIds) => {
            const byRef = new Map(p.items.map((i) => [i.refId ?? "", i]));
            p.onChange(
              renumber(
                orderedIds
                  .map((id) => byRef.get(id))
                  .filter((i): i is SetupItem => !!i),
              ),
            );
          }}
          renderRow={({ item }, { index, wrapHandle }) => (
            <View
              height={REORDER_ROW}
              flexDirection="row"
              alignItems="center"
              gap={8}
              borderBottomWidth={1}
              borderColor="$border"
            >
              {wrapHandle(
                <ExerciseReorderHandle
                  label={title(item)}
                  position={index + 1}
                  total={p.items.length}
                  onMove={(d) => move(index, d)}
                  draggable
                />,
              )}
              <Text
                flex={1}
                fontFamily="$body"
                fontWeight="600"
                fontSize={15}
                color="$text"
              >
                {title(item)}
              </Text>
            </View>
          )}
        />
        <LinkButton
          onPress={() => setReordering(false)}
          testID="starter-reorder-done"
        >
          {t("done")}
        </LinkButton>
      </View>
    );
  }

  return (
    <View testID="starter-forms">
      {p.items.map((item, index) => {
        const form = byId.get(item.refId ?? "");
        return (
          <Block key={item.refId ?? index} testID={`starter-${item.refId}`}>
            <BlockHead
              title={title(item)}
              sub={formMeta(form)}
              leading={<IconGrip size={16} color={color.$text3} />}
              trailing={
                <RemoveButton
                  label={title(item)}
                  onPress={() => p.onChange(without(p.items, index))}
                  testID={`starter-remove-${item.refId}`}
                />
              }
            />
            <QuestionsToggle
              questions={form?.version?.questions ?? []}
              testID={`starter-questions-${item.refId}`}
            />
          </Block>
        );
      })}
      {p.items.length > 1 ? (
        <LinkButton
          onPress={() => setReordering(true)}
          testID="starter-reorder-open"
        >
          {t("coach:setup.reorder")}
        </LinkButton>
      ) : null}
      <LibraryPicker
        label={t("coach:setup.addForm")}
        empty={t("coach:setup.noForms")}
        loading={p.libraryLoading}
        rows={available.map((f) => ({
          id: f.id,
          title: f.title,
          sub: formMeta(f),
        }))}
        onAdd={(id) => p.onChange(withAdded(p.items, id))}
        testID="starter-picker"
      />
    </View>
  );
}

// ── C11m Repeating check-ins ─────────────────────────────────────────────────

const REPEATING = new Set(["once", "weekly", "daily"]);

export function checkinsSub(
  items: readonly SetupItem[],
  schedules: ReadonlyMap<string, FormSchedule>,
  clientFirst: string,
): string {
  const first = items[0]?.refId ? schedules.get(items[0].refId) : undefined;
  const rule = first ? ruleFor(first, items[0]!.config.override) : null;
  const starts =
    rule?.trigger === "weekly" && rule.weekday
      ? t("coach:setup.startsOn", {
          name: clientFirst,
          day: weekdayLong(rule.weekday),
        })
      : t("coach:setup.starts", { name: clientFirst });
  return starts;
}

export function CheckinsBody(
  p: BodyBase & {
    forms: readonly CoachForm[];
    schedules: readonly FormSchedule[];
    libraryLoading: boolean;
  },
) {
  const { color } = usePalette();
  const t = useT();
  const formById = new Map(p.forms.map((f) => [f.id, f]));
  const scheduleById = new Map(p.schedules.map((s) => [s.id, s]));
  const chosen = new Set(p.items.map((i) => i.refId));
  const available = p.schedules.filter(
    (s) =>
      !chosen.has(s.id) &&
      s.status !== "stopped" &&
      s.audience === "selected" &&
      REPEATING.has(s.trigger),
  );
  const onRule = (index: number, schedule: FormSchedule, rule: RuleFields) => {
    const override = overrideFrom(schedule, rule);
    p.onChange(
      p.items.map((it, i) =>
        i === index ? { ...it, config: override ? { override } : {} } : it,
      ),
    );
  };
  return (
    <View testID="checkins">
      {p.items.map((item, index) => {
        const schedule = item.refId ? scheduleById.get(item.refId) : undefined;
        const form = schedule ? formById.get(schedule.formId) : undefined;
        const title = form?.title ?? t("coach:setup.checkIn");
        const rule = schedule ? ruleFor(schedule, item.config.override) : null;
        return (
          <Block key={item.refId ?? index} testID={`checkin-${item.refId}`}>
            <BlockHead
              title={title}
              sub={t("coach:words.questions", {
                count: form ? questionCount(form) : 0,
              })}
              leading={<IconClipboard size={16} color={color.$text3} />}
              trailing={
                <RemoveButton
                  label={title}
                  onPress={() => p.onChange(without(p.items, index))}
                  testID={`checkin-remove-${item.refId}`}
                />
              }
            />
            <QuestionsToggle
              questions={form?.version?.questions ?? []}
              testID={`checkin-questions-${item.refId}`}
            />
            {schedule && rule ? (
              <View>
                <FieldLabel>{t("coach:setup.howOften")}</FieldLabel>
                <SegRow
                  label={t("coach:setup.howOften")}
                  value={schedule.trigger as "once" | "weekly" | "daily"}
                  onChange={() => {}}
                  options={[
                    {
                      value: "once",
                      label: t("coach:setup.once"),
                      disabled: true,
                    },
                    {
                      value: "weekly",
                      label: t("coach:setup.weekly"),
                      disabled: true,
                    },
                    {
                      value: "daily",
                      label: t("coach:setup.daily"),
                      disabled: true,
                    },
                  ]}
                  testID={`checkin-often-${item.refId}`}
                />
                <Text
                  fontFamily="$body"
                  fontSize={12}
                  color="$text3"
                  marginTop={4}
                >
                  {t("coach:setup.sendRule")}
                </Text>
                <RuleFieldsPresenter
                  trigger={schedule.trigger}
                  rule={rule}
                  onChange={(next) => onRule(index, schedule, next)}
                  testID={`checkin-rule-${item.refId}`}
                />
              </View>
            ) : null}
          </Block>
        );
      })}
      <LibraryPicker
        label={t("coach:setup.addCheckIn")}
        empty={t("coach:setup.noCheckIns")}
        loading={p.libraryLoading}
        rows={available.map((s) => ({
          id: s.id,
          title: formById.get(s.formId)?.title ?? t("coach:setup.checkIn"),
          sub:
            s.trigger === "weekly" && s.weekday
              ? t("coach:setup.weeklyAt", {
                  day: weekdaysLabel([s.weekday]),
                  time: s.timeLocal ?? "",
                }).trim()
              : s.trigger === "daily"
                ? t("coach:setup.dailyAt", { time: s.timeLocal ?? "" }).trim()
                : t("coach:setup.once"),
        }))}
        onAdd={(id) => p.onChange(withAdded(p.items, id))}
        testID="checkin-picker"
      />
    </View>
  );
}

// ── C11n Programme ───────────────────────────────────────────────────────────

export function ProgrammeBody(
  p: BodyBase & {
    programmes: readonly ProgramSummary[];
    workouts: Readonly<Record<string, readonly ProgramWorkoutEntry[]>>;
    libraryLoading: boolean;
    offline: boolean;
  },
) {
  const { wash } = usePalette();
  const t = useT();
  const [replacing, setReplacing] = useState<number | null>(null);
  const byId = new Map(p.programmes.map((x) => [x.id, x]));
  const chosen = new Set(p.items.map((i) => i.refId));
  const available = p.programmes.filter(
    (x) => !chosen.has(x.id) && x.workoutCount > 0,
  );
  const add = (id: string) => {
    if (replacing !== null) {
      p.onChange(
        renumber(
          p.items.map((it, i) =>
            i === replacing ? { refId: id, config: {}, sortOrder: i } : it,
          ),
        ),
      );
      setReplacing(null);
      return;
    }
    p.onChange(withAdded(p.items, id));
  };
  return (
    <View testID="programme">
      {p.items.map((item, index) => {
        const programme = byId.get(item.refId ?? "");
        const name = programme?.name ?? t("coach:events.programme");
        const rows = [...(p.workouts[item.refId ?? ""] ?? [])].sort(
          (a, b) => a.position - b.position,
        );
        const week = programme
          ? rows.slice(0, Math.max(1, programme.daysPerWeek))
          : rows;
        return (
          <Block key={item.refId ?? index} testID={`programme-${item.refId}`}>
            <BlockHead
              title={name}
              sub={programmeMeta(programme)}
              trailing={
                <View flexDirection="row" gap={12}>
                  <LinkButton
                    onPress={() =>
                      setReplacing(replacing === index ? null : index)
                    }
                    testID={`programme-change-${item.refId}`}
                  >
                    {t("coach:schedule.change")}
                  </LinkButton>
                  <LinkButton
                    onPress={() => p.onChange(without(p.items, index))}
                    testID={`programme-remove-${item.refId}`}
                  >
                    {t("coach:plans.removeConfirm")}
                  </LinkButton>
                </View>
              }
            />
            {week.length > 0 ? (
              <View marginTop={8}>
                <FieldLabel top={4}>{t("coach:setup.weekOne")}</FieldLabel>
                {week.map((w, i) => (
                  <View
                    key={w.id}
                    flexDirection="row"
                    alignItems="center"
                    gap={10}
                    paddingVertical={10}
                    borderBottomWidth={1}
                    borderBottomColor="$border"
                  >
                    <View flex={1}>
                      <Text
                        fontFamily="$body"
                        fontWeight="500"
                        fontSize={15}
                        color="$text"
                      >
                        {w.name}
                      </Text>
                      {w.estimatedDurationMinutes ? (
                        <Text fontFamily="$body" fontSize={12} color="$text3">
                          {t("coach:setup.aboutMinutes", {
                            number: w.estimatedDurationMinutes,
                          })}
                        </Text>
                      ) : null}
                    </View>
                    {index === 0 && i === 0 ? (
                      <View
                        height={22}
                        paddingHorizontal={8}
                        borderRadius={9999}
                        backgroundColor={wash("accentTrainer", 0.14)}
                        justifyContent="center"
                      >
                        <Text
                          fontFamily="$body"
                          fontWeight="600"
                          fontSize={11}
                          color="$accentTrainerBright"
                        >
                          {t("coach:calendar.next")}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ))}
              </View>
            ) : null}
          </Block>
        );
      })}
      <LibraryPicker
        label={
          replacing !== null
            ? t("coach:setup.pickProgramme")
            : p.items.length > 0
              ? t("coach:setup.anotherProgramme")
              : t("coach:setup.addProgramme")
        }
        empty={t("coach:setup.noProgrammes")}
        loading={p.libraryLoading}
        offline={p.offline}
        rows={available.map((x) => ({
          id: x.id,
          title: x.name,
          sub: programmeMeta(x),
        }))}
        onAdd={add}
        testID="programme-picker"
      />
    </View>
  );
}

// ── C11o Calorie and macro targets ───────────────────────────────────────────

const MACROS = [
  ["proteinG", "protein"],
  ["carbsG", "carbs"],
  ["fatG", "fat"],
] as const;

/** One target: keeps what's typed, so a decimal mark survives the keystroke. */
function TargetInput(p: {
  value: unknown;
  onChange: (value: number | null) => void;
  accessibilityLabel: string;
  testID: string;
}) {
  const field = useNumberText(
    typeof p.value === "number" ? p.value : null,
    p.onChange,
  );
  return (
    <FieldInput
      value={field.text}
      onChangeText={field.onChangeText}
      accessibilityLabel={p.accessibilityLabel}
      keyboardType="numeric"
      testID={p.testID}
    />
  );
}

export function TargetsBody(p: BodyBase) {
  const t = useT();
  const coachSets = p.items.length > 0;
  const numbers = targetNumbers(p.items[0]);
  const [editing, setEditing] = useState(!numbers);
  const config = p.items[0]?.config ?? {};
  const set = (key: string, value: number | null) =>
    p.onChange([
      {
        refId: null,
        sortOrder: 0,
        config: { ...config, [key]: value },
      },
    ]);
  return (
    <View testID="targets">
      <SegRow
        label={t("coach:setup.whoSets")}
        value={coachSets ? "coach" : "client"}
        onChange={(who) => {
          if (who === "coach" && !coachSets) {
            setEditing(true);
            p.onChange([{ refId: null, sortOrder: 0, config: {} }]);
          }
          if (who === "client" && coachSets) p.onChange([]);
        }}
        options={[
          { value: "coach", label: t("coach:setup.youSet") },
          {
            value: "client",
            label: t("coach:setup.theySet", { name: p.clientFirst }),
          },
        ]}
        testID="targets-who"
      />
      {coachSets ? (
        editing || !numbers ? (
          <View flexDirection="row" flexWrap="wrap" gap={12} marginTop={6}>
            <View width="47%">
              <FieldLabel>{t("coach:setup.kcalADay")}</FieldLabel>
              <TargetInput
                value={config.dailyKcal}
                onChange={(v) => set("dailyKcal", v)}
                accessibilityLabel={t("coach:setup.caloriesADay")}
                testID="targets-kcal"
              />
            </View>
            {MACROS.map(([key, macro]) => (
              <View key={key} width="47%">
                <FieldLabel>{t(`coach:setup.grams.${macro}`)}</FieldLabel>
                <TargetInput
                  value={config[key]}
                  onChange={(v) => set(key, v)}
                  accessibilityLabel={t(`coach:setup.gramsLabel.${macro}`)}
                  testID={`targets-${key}`}
                />
              </View>
            ))}
          </View>
        ) : (
          <View marginTop={18}>
            <View flexDirection="row" alignItems="baseline" gap={8}>
              <Text
                fontFamily="$mono"
                fontWeight="700"
                fontSize={64}
                lineHeight={68}
                letterSpacing={-2.5}
                color="$text"
                testID="targets-kcal-value"
              >
                {formatKcal(numbers.dailyKcal)}
              </Text>
              <Text
                fontFamily="$mono"
                fontWeight="500"
                fontSize={18}
                color="$text3"
              >
                {t("coach:setup.kcalADay")}
              </Text>
            </View>
            <View
              flexDirection="row"
              marginTop={16}
              paddingVertical={12}
              borderTopWidth={1}
              borderBottomWidth={1}
              borderColor="$border2"
            >
              {MACROS.map(([key, macro], i) => (
                <View
                  key={key}
                  flex={1}
                  gap={3}
                  paddingLeft={i === 0 ? 0 : 14}
                  borderLeftWidth={i === 0 ? 0 : 1}
                  borderLeftColor="$border"
                >
                  <Text
                    fontFamily="$mono"
                    fontWeight="700"
                    fontSize={20}
                    color="$text"
                  >
                    {formatKcal(numbers[key])}
                    <Text fontFamily="$mono" fontSize={12} color="$text3">
                      {t("coach:setup.gram")}
                    </Text>
                  </Text>
                  <Text
                    fontFamily="$body"
                    fontWeight="600"
                    fontSize={10}
                    letterSpacing={1.6}
                    textTransform="uppercase"
                    color="$text3"
                  >
                    {t(`coach:targets.${macro}`)}
                  </Text>
                </View>
              ))}
            </View>
            <LinkButton onPress={() => setEditing(true)} testID="targets-edit">
              {t("coach:setup.editNumbers")}
            </LinkButton>
          </View>
        )
      ) : null}
      {coachSets ? (
        <Text
          fontFamily="$body"
          fontSize={12.5}
          lineHeight={18}
          color="$text3"
          marginTop={4}
        >
          {t("coach:setup.restDays", { name: p.clientFirst })}
        </Text>
      ) : null}
    </View>
  );
}

// ── C11p Meal plan ───────────────────────────────────────────────────────────

export function MealPlanBody(
  p: BodyBase & {
    plans: readonly SetupMealPlan[];
    libraryLoading: boolean;
    offline: boolean;
  },
) {
  const t = useT();
  const byId = new Map(p.plans.map((x) => [x.id, x]));
  const chosen = new Set(p.items.map((i) => i.refId));
  const available = p.plans.filter((x) => !chosen.has(x.id));
  return (
    <View testID="meal-plan">
      {p.items.length === 0 ? (
        <Text fontFamily="$body" fontSize={13} color="$text3" marginBottom={4}>
          {t("coach:setup.noMealPlan")}
        </Text>
      ) : null}
      {p.items.map((item, index) => {
        const plan = byId.get(item.refId ?? "");
        const name = plan?.name ?? t("coach:plans.mealPlan");
        return (
          <Block key={item.refId ?? index} testID={`plan-${item.refId}`}>
            <BlockHead
              title={name}
              sub={planMeta(plan)}
              trailing={
                <LinkButton
                  onPress={() => p.onChange(without(p.items, index))}
                  testID={`plan-remove-${item.refId}`}
                >
                  {t("coach:plans.removeConfirm")}
                </LinkButton>
              }
            />
          </Block>
        );
      })}
      <AlwaysOpenList
        empty={
          p.libraryLoading
            ? t("coach:setup.libraryLoading")
            : p.offline
              ? t("coach:setup.libraryOffline")
              : p.plans.length === 0
                ? t("coach:setup.noPlans")
                : null
        }
        rows={available.map((x) => ({
          id: x.id,
          title: x.name,
          sub: planMeta(x),
        }))}
        onAdd={(id) => p.onChange(withAdded(p.items, id))}
        testID="plan-picker"
      />
    </View>
  );
}

/** C11p lists the coach's plans with Add straight away (no toggle). */
function AlwaysOpenList(p: {
  empty: string | null;
  rows: readonly { id: string; title: string; sub: string }[];
  onAdd: (id: string) => void;
  testID: string;
}) {
  const t = useT();
  if (p.empty) {
    return (
      <Text
        fontFamily="$body"
        fontSize={12.5}
        color="$text3"
        testID={`${p.testID}-empty`}
      >
        {p.empty}
      </Text>
    );
  }
  return (
    <View testID={p.testID}>
      {p.rows.map((r) => (
        <View
          key={r.id}
          flexDirection="row"
          alignItems="center"
          gap={12}
          paddingVertical={12}
          borderBottomWidth={1}
          borderBottomColor="$border"
        >
          <View flex={1} minWidth={0} gap={2}>
            <Text
              fontFamily="$body"
              fontWeight="500"
              fontSize={15}
              color="$text"
            >
              {r.title}
            </Text>
            <Text fontFamily="$body" fontSize={12} color="$text3">
              {r.sub}
            </Text>
          </View>
          <Pressable
            onPress={() => p.onAdd(r.id)}
            accessibilityRole="button"
            accessibilityLabel={t("coach:setup.addNamed", { title: r.title })}
            testID={`${p.testID}-add-${r.id}`}
            style={{ minHeight: 44, justifyContent: "center" }}
          >
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={13}
              color="$accentTrainerText"
            >
              {t("coach:overview.add")}
            </Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

// ── C11q Resources ───────────────────────────────────────────────────────────

function resourceSub(r: SetupResource | undefined): string {
  return resourceKind(r);
}

export function ResourcesBody(
  p: BodyBase & {
    resources: readonly SetupResource[];
    libraryLoading: boolean;
    offline: boolean;
  },
) {
  const t = useT();
  const byId = new Map(p.resources.map((x) => [x.id, x]));
  const chosen = new Set(p.items.map((i) => i.refId));
  const available = p.resources.filter(
    (x) => !chosen.has(x.id) && !x.archivedAt,
  );
  return (
    <View testID="resources">
      {p.items.map((item, index) => {
        const resource = byId.get(item.refId ?? "");
        const title = resource?.title ?? t("coach:setup.kind.resource");
        return (
          <Block key={item.refId ?? index} testID={`resource-${item.refId}`}>
            <BlockHead
              title={title}
              sub={resourceSub(resource)}
              trailing={
                <RemoveButton
                  label={title}
                  onPress={() => p.onChange(without(p.items, index))}
                  testID={`resource-remove-${item.refId}`}
                />
              }
            />
          </Block>
        );
      })}
      <LibraryPicker
        label={t("coach:setup.addFromLibrary")}
        empty={t("coach:setup.noResources")}
        loading={p.libraryLoading}
        offline={p.offline}
        rows={available.map((x) => ({
          id: x.id,
          title: x.title,
          sub: resourceSub(x),
        }))}
        onAdd={(id) => p.onChange(withAdded(p.items, id))}
        testID="resource-picker"
      />
    </View>
  );
}

// ── C11r Welcome message ─────────────────────────────────────────────────────

export const WELCOME_MAX = 1000;

export function WelcomeBody(p: BodyBase & { programmeName: string | null }) {
  const t = useT();
  const text = welcomeText(p.items[0]);
  const setText = (next: string) =>
    p.onChange(
      next === ""
        ? []
        : [{ refId: null, sortOrder: 0, config: { text: next } }],
    );
  const append = (word: string) => {
    const sep = text === "" || text.endsWith(" ") ? "" : " ";
    setText(`${text}${sep}${word}`.slice(0, WELCOME_MAX));
  };
  return (
    <View testID="welcome">
      <FieldLabel top={4}>{t("coach:today.message")}</FieldLabel>
      <FieldInput
        value={text}
        onChangeText={setText}
        accessibilityLabel={t("coach:today.message")}
        multiline
        maxLength={WELCOME_MAX}
        testID="welcome-text"
      />
      <View flexDirection="row" gap={8} marginTop={8}>
        <ChipButton
          label={t("coach:setup.plusFirstName")}
          onPress={() => append(p.clientFirst)}
          testID="welcome-first"
        />
        {p.programmeName ? (
          <ChipButton
            label={t("coach:setup.plusProgramme")}
            onPress={() => append(p.programmeName!)}
            testID="welcome-programme"
          />
        ) : null}
      </View>
    </View>
  );
}

function ChipButton(p: { label: string; onPress: () => void; testID: string }) {
  const { edge } = usePalette();
  return (
    <Pressable onPress={p.onPress} accessibilityRole="button" testID={p.testID}>
      <View
        height={36}
        paddingHorizontal={14}
        borderRadius={9999}
        borderWidth={1}
        borderColor={edge("accentTrainer", 0.45)}
        backgroundColor="$accentTrainerDim"
        justifyContent="center"
      >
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
