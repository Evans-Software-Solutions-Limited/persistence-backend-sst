import { View } from "react-native";

import { PLogoMark } from "@/ui/components/brand/PLogoMark";
import { CoachAttribution } from "@/ui/components/composite/CoachAttribution";
import {
  FlatRow,
  type FlatTone,
  InitialsDisc,
  OutlineButton,
  PageButton,
  PillButton,
  PlayButton,
  RowIcon,
  SectionHeading,
  ShowAllRow,
  StatStrip,
  SubTabs,
  TextAction,
} from "@/ui/components/composite/Flat";
import { HabitTile } from "@/ui/components/composite/HabitTile";
import { PRCard } from "@/ui/components/composite/PRCard";
import { ProgrammeCard } from "@/ui/components/composite/ProgrammeCard";
import { SearchBar } from "@/ui/components/composite/SearchBar";
import { WorkoutCarouselCard } from "@/ui/components/composite/WorkoutCarouselCard";
import { FilterChip } from "@/ui/components/exercises/FilterChip/FilterChip";
import { Avatar } from "@/ui/components/foundation/Avatar";
import { Bar } from "@/ui/components/foundation/Bar";
import { Field } from "@/ui/components/foundation/Field";
import { IconBtn } from "@/ui/components/foundation/IconBtn";
import { LinearSlider } from "@/ui/components/foundation/LinearSlider";
import { Pill } from "@/ui/components/foundation/Pill";
import { RepRange } from "@/ui/components/foundation/RepRange";
import { MultiRing, Ring } from "@/ui/components/foundation/Ring";
import { Stat } from "@/ui/components/foundation/Stat";
import { IconBell, IconDumbbell, IconPlus } from "@/ui/components/icons";
import { SessionExerciseCard } from "@/ui/components/session/SessionExerciseCard/SessionExerciseCard";
import { SetLogger } from "@/ui/components/session/SetLogger/SetLogger";
import type { ExerciseSet } from "@/domain/models/session";
import type { Scene } from ".";

const noop = () => undefined;
const TONES = [
  "primary",
  "gold",
  "trainer",
  "ember",
  "success",
  "error",
] as const;
const FLAT_TONES: FlatTone[] = [
  "primary",
  "trainer",
  "gold",
  "ember",
  "danger",
  "success",
  "neutral",
  "muted",
];
const page = { padding: 16, gap: 12 } as const;
const row = {
  flexDirection: "row",
  flexWrap: "wrap",
  alignItems: "center",
  gap: 8,
} as const;

const set = (id: string, setNumber: number): ExerciseSet => ({
  id,
  sessionExerciseId: "se-1",
  setNumber,
  weightKg: setNumber === 1 ? 80 : null,
  reps: setNumber === 1 ? 10 : null,
  rpe: null,
  durationSeconds: null,
  distanceMeters: null,
  isCompleted: false,
  completedAt: null,
});

const logger = {
  setNumber: 1,
  previous: { weightKg: 75, reps: 10 },
  targetReps: "8–10",
  onChange: noop,
  onRemove: noop,
  onFillPrevious: noop,
};

const card = {
  previousSetsBySetNumber: { 1: { weightKg: 75, reps: 10 } },
  targetSets: 2,
  targetRepsMin: 8,
  targetRepsMax: 10,
  restSeconds: 90,
  onLogSet: noop,
  onUpdateSet: noop,
  onRemoveSet: noop,
  onOpenNotes: noop,
  onSubstitute: noop,
  onRemoveExercise: noop,
  onTapExercise: noop,
  onStartRest: noop,
  onSkip: noop,
};

export const componentsScenes: Record<string, Scene> = {
  "ui-pills": {
    render: () => (
      <View style={page}>
        <PLogoMark size={32} />
        {[false, true].map((filled) => (
          <View key={String(filled)} style={row}>
            {[...TONES, "neutral" as const].map((tone) => (
              <Pill key={tone} tone={tone} filled={filled}>
                {tone}
              </Pill>
            ))}
          </View>
        ))}
        <View style={row}>
          {[...TONES, "neutral" as const, "ghost" as const].map((tone) => (
            <IconBtn key={tone} tone={tone} icon={<IconPlus size={18} />} />
          ))}
          <IconBtn active icon={<IconPlus size={18} />} />
          <IconBtn icon={<IconBell size={18} />} badgeCount={4} />
        </View>
        <View style={row}>
          {(["primary", "gold", "trainer"] as const).map((tone) => (
            <Avatar key={tone} tone={tone} initials="BE" size={48} />
          ))}
          {(["success", "warning", "error"] as const).map((dot) => (
            <Avatar key={dot} initials="AB" dot={dot} />
          ))}
          <Avatar initials="CO" badge="COACH" />
          <Avatar initials="NE" badge="PT" badgeTone="neutral" />
        </View>
        <View style={row}>
          <FilterChip active onPress={noop} icon={<IconDumbbell size={14} />}>
            Chest
          </FilterChip>
          <FilterChip onPress={noop} icon={<IconDumbbell size={14} />}>
            Back
          </FilterChip>
        </View>
        <SearchBar placeholder="Search" value="" onChangeText={noop} />
        <SearchBar placeholder="Search" value="Bench" onChangeText={noop} />
        <Field label="Name" required>
          <View style={row}>
            <RepRange min={8} max={10} onMin={noop} onMax={noop} />
          </View>
        </Field>
        <Field label="Notes" optional>
          <CoachAttribution name="Sam" />
        </Field>
        <CoachAttribution name="Sam" variant="banner" />
      </View>
    ),
  },
  "ui-charts": {
    render: () => (
      <View style={page}>
        <Bar pct={0.6} />
        <Bar pct={0.4} glow />
        <View style={row}>
          <Ring pct={0.7} />
          <Ring pct={0.3} glow />
          <MultiRing
            rings={[
              { pct: 0.8, color: "#22D3EE" },
              { pct: 0.5, color: "#A78BFA" },
            ]}
          />
        </View>
        <View style={row}>
          {(["text", "primary", "gold", "trainer", "ember"] as const).map(
            (tone, i) => (
              <Stat
                key={tone}
                tone={tone}
                value={128}
                unit="kg"
                label={tone}
                trend={i % 2 ? -4 : 6}
                sub="week"
              />
            ),
          )}
        </View>
        <LinearSlider
          min={0}
          max={10}
          value={4}
          onValueChange={noop}
          thumbBorderColor="#22D3EE"
        />
        <LinearSlider
          min={0}
          max={10}
          value={7}
          onValueChange={noop}
          fillColor="#A78BFA"
          thumbBorderColor="#A78BFA"
          glow
        />
        {TONES.filter((t) => t !== "error").map((tone) => (
          <View key={tone} style={row}>
            {(["done", "today", "missed", "locked"] as const).map((state) => (
              <HabitTile key={state} state={state} tone={tone as "primary"} />
            ))}
            <HabitTile state="done" tone={tone as "primary"} current />
            <HabitTile state="done" tone={tone as "primary"} count={3} />
            <HabitTile state="today" tone={tone as "primary"} plus />
          </View>
        ))}
      </View>
    ),
  },
  "ui-flat": {
    render: () => (
      <View style={page}>
        <SectionHeading
          title="Today"
          meta="2 due"
          link={{ label: "See all", onPress: noop }}
        />
        <SectionHeading
          title="Coach"
          link={{ label: "Off", onPress: noop, disabled: true }}
        />
        <SubTabs options={["Mine", "Shared"]} value="Mine" onChange={noop} />
        <View style={row}>
          {FLAT_TONES.map((tone) => (
            <RowIcon key={tone} tone={tone} icon={IconDumbbell} />
          ))}
        </View>
        <View style={row}>
          {FLAT_TONES.map((tone) => (
            <PlayButton key={tone} tone={tone} label={tone} onPress={noop} />
          ))}
        </View>
        <View style={row}>
          {FLAT_TONES.map((tone) => (
            <TextAction key={tone} tone={tone} onPress={noop}>
              {tone}
            </TextAction>
          ))}
        </View>
        <View>
          <FlatRow
            first
            eyebrow="Push"
            title="Bench day"
            detail="4 exercises"
            leading={<InitialsDisc initials="BE" />}
            onPress={noop}
          />
          <FlatRow
            title="Overdue"
            titleTone="primary"
            detail="Due yesterday"
            detailTone="warning"
            trailing={<PillButton onPress={noop}>Fill in</PillButton>}
          />
          <ShowAllRow onPress={noop}>Show all 7 workouts</ShowAllRow>
        </View>
        <StatStrip
          testID="strip"
          cells={[
            { key: "a", value: "12", unit: "/14", label: "Done" },
            { key: "b", value: "86", unit: "%", label: "Rate", window: "Week" },
          ]}
        />
        <View style={row}>
          <OutlineButton icon={IconPlus} onPress={noop}>
            Add
          </OutlineButton>
        </View>
        {(["primary", "soft", "danger", "outline"] as const).map((look) => (
          <PageButton key={look} look={look} icon={IconPlus} onPress={noop}>
            {look}
          </PageButton>
        ))}
        <PageButton disabled onPress={noop}>
          disabled
        </PageButton>
      </View>
    ),
  },
  "ui-cards": {
    render: () => (
      <View style={page}>
        <View style={row}>
          <PRCard
            exerciseName="Bench Press"
            value={85}
            unit="kg"
            delta="+5"
            date="2 days ago"
          />
          <PRCard exerciseName="Squat" value={1} unit="kg" date="" loading />
        </View>
        <ProgrammeCard
          programName="Strength block"
          week={3}
          totalWeeks={8}
          coachName="Sam"
          onPress={noop}
          testID="programme"
        />
        <ProgrammeCard
          programName="Coach block"
          week={2}
          totalWeeks={null}
          accent="trainer"
        />
        <WorkoutCarouselCard
          title="Push day"
          mins={45}
          sub="Chest and shoulders"
          chips={["chest"]}
          coachAssigned
          primary
          onPress={noop}
        />
        <WorkoutCarouselCard
          title="Pull day"
          mins={30}
          sub="Back"
          chips={["back"]}
        />
      </View>
    ),
  },
  "ui-session": {
    render: () => (
      <View style={page}>
        <SessionExerciseCard
          {...card}
          exercise={{
            id: "se-1",
            sessionId: "s-1",
            exerciseId: "ex",
            exerciseName: "Bench Press",
            sortOrder: 0,
            supersetGroup: null,
            isSubstituted: false,
            originalExerciseId: null,
            notes: "Elbows in",
            sets: [set("set-1", 1), set("set-2", 2)],
          }}
        />
        {(["saved", "sending", "notsent", "none"] as const).map((state) => (
          <SetLogger
            key={state}
            {...logger}
            set={set(state, 1)}
            syncState={state}
          />
        ))}
        <SetLogger {...logger} previous={null} set={set("empty", 2)} />
      </View>
    ),
  },
};
