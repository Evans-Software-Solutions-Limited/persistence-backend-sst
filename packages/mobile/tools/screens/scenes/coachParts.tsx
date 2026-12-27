import { View } from "react-native";

import { MuscleMap } from "@/ui/components/summary/MuscleMap";
import { AddExerciseListItem } from "@/ui/components/workouts/AddExercisePopover/AddExerciseListItem";
import { ExerciseDetailsModal } from "@/ui/components/workouts/AddExercisePopover/ExerciseDetailsModal";
import { ExerciseReorderHandle } from "@/ui/components/workouts/ExerciseReorderHandle";
import {
  ReorderButton,
  ReorderModeBar,
} from "@/ui/components/workouts/ReorderControls";
import { SemiCircleSlider } from "@/ui/components/workouts/SemiCircleSlider";
import { IconDumbbell } from "@/ui/components/icons";
import {
  ChoiceChips,
  CountText,
  DayChips,
  EyebrowHead,
  FieldButton,
  FieldInput,
  InDevelopment,
  LinkButton,
  ListRow,
  Note,
  SectionHead,
  SegRow,
  StatusPill,
  ToggleRow,
} from "@/ui/presenters/coachForms/kit";
import {
  ActionsSheetPresenter,
  ConfirmSheetPresenter,
  PickerSheetPresenter,
  SendPlanSheetPresenter,
} from "@/ui/presenters/coachMealPlans/CoachPlanSheets";
import { ClientPhotosTabPresenter } from "@/ui/presenters/coachPhotos/ClientPhotosTabPresenter";
import {
  CoachPhotoTile,
  CompareStripRow,
} from "@/ui/presenters/coachPhotos/kit";
import {
  CoachAvatar,
  Eyebrow,
  WarnNote,
} from "@/ui/presenters/coaching/coachingKit";
import { PButton } from "@/ui/presenters/quickActions/PButton";
import { QuickActionsPanelPresenter } from "@/ui/presenters/quickActions/QuickActionsPanelPresenter";
import type { Scene } from ".";

const noop = () => undefined;
const page = { padding: 16, gap: 10 } as const;
const row = { flexDirection: "row", flexWrap: "wrap", gap: 12 } as const;

const options = [
  { value: "a", label: "Weekly" },
  { value: "b", label: "Monthly" },
];

const rows = [
  {
    id: "start",
    icon: IconDumbbell,
    title: "Start a workout",
    subtitle: "Pick a saved one",
    isNew: true,
    onPress: noop,
  },
  {
    id: "push",
    icon: IconDumbbell,
    title: "Push A",
    startLabel: "Start Push A",
    onPress: noop,
  },
  {
    id: "off",
    icon: IconDumbbell,
    title: "Log food",
    disabled: true,
    onPress: noop,
  },
];

const running = {
  eyebrow: "Workout running",
  title: "Push A",
  elapsed: "12:04",
  detail: "3 of 5 exercises",
  button: "Open workout",
  note: "Finish it to start another.",
  onOpen: noop,
};

const panel = (mode: "athlete" | "coach") => (
  <View style={page}>
    <QuickActionsPanelPresenter
      mode={mode}
      running={running}
      rows={rows}
      maxHeight={700}
      modeSwitch={{ to: mode === "coach" ? "athlete" : "coach", onPress: noop }}
      open
    />
  </View>
);

const workouts = (state: "failed" | "none" | "list") => ({
  state,
  rows:
    state === "list"
      ? [{ id: "w", title: "Push A", subtitle: "5 exercises", onPress: noop }]
      : [],
  onCreate: noop,
  onRetry: noop,
  onSeeAll: noop,
  onBack: noop,
});

const photo = (pose: "Front" | "Side" | "Back") => ({ pose, photo: null });
const set = (id: string, dateLabel: string) => ({
  id,
  dateLabel,
  photos: [photo("Front"), photo("Side"), photo("Back")],
});

const photosTab = {
  clientFirst: "Sam",
  onCompare: noop,
  onOpenLatest: noop,
  onOpenSet: noop,
  onRetry: noop,
};

export const coachPartsScenes: Record<string, Scene> = {
  "gc-forms": {
    coach: true,
    render: () => (
      <View style={page}>
        <SectionHead title="Check-ins" onAdd={noop} />
        <EyebrowHead title="Habits" onAdd={noop} />
        <ListRow title="Sam Lee" subtitle="Overdue" subtitleTone="warn" />
        <ListRow
          title="Ellie Hart"
          subtitle="Due Monday"
          right={<CountText text="13/14" muted={false} />}
          onPress={noop}
        />
        <CountText text="—" muted />
        <View style={row}>
          <StatusPill tone="done" text="Done" />
          <StatusPill tone="waiting" text="Waiting" />
          <StatusPill tone="paused" text="Paused" />
          <StatusPill tone="review" text="To review" />
        </View>
        <InDevelopment title="Programmes" />
        <Note onDismiss={noop}>You are offline.</Note>
        <SegRow label="Every" value="a" options={options} onChange={noop} />
        <DayChips value={2} onChange={noop} />
        <ChoiceChips
          label="Every"
          value="a"
          options={options}
          onChange={noop}
        />
        <FieldButton accessibilityLabel="Date">Monday</FieldButton>
        <FieldInput
          value=""
          placeholder="Add a note"
          accessibilityLabel="Note"
          onChangeText={noop}
        />
        <FieldInput
          value="Weigh in first thing"
          accessibilityLabel="Note"
          onChangeText={noop}
        />
        <View style={row}>
          <LinkButton onPress={noop}>Add question</LinkButton>
          <LinkButton onPress={noop} disabled>
            Add question
          </LinkButton>
        </View>
        <ToggleRow
          label="Remind"
          detail="The day before"
          value
          onChange={noop}
        />
        <ToggleRow label="Repeat" value={false} onChange={noop} />
      </View>
    ),
  },
  "gc-plan-send": {
    coach: true,
    render: () => (
      <SendPlanSheetPresenter
        visible
        mode="send"
        planName="Lean bulk"
        versusTarget="2,476 / 2,500"
        clientFirst="Sam"
        chooseClientLabel="Sam Lee"
        onChooseClient={noop}
        note=""
        noteError="Keep it under 500 characters."
        busy={false}
        online={false}
        error="Couldn't send."
        canSubmit
        onNote={noop}
        onSubmit={noop}
        onClose={noop}
      />
    ),
  },
  "gc-plan-actions": {
    coach: true,
    render: () => (
      <ActionsSheetPresenter
        visible
        title="Lean bulk"
        actions={[
          { key: "edit", title: "Edit plan", subtitle: "Changes for Sam" },
          { key: "remove", title: "Remove from Sam", danger: true },
        ]}
        onAction={noop}
        onClose={noop}
      />
    ),
  },
  "gc-plan-confirm": {
    coach: true,
    render: () => (
      <ConfirmSheetPresenter
        visible
        title="Remove Lean bulk?"
        body="Sam will no longer see it."
        confirmLabel="Remove"
        busy={false}
        onConfirm={noop}
        onClose={noop}
      />
    ),
  },
  "gc-plan-picker": {
    coach: true,
    render: () => (
      <PickerSheetPresenter
        visible
        title="Choose a plan"
        empty="No plans"
        selectedId="a"
        options={[
          {
            id: "a",
            title: "Lean bulk",
            subtitle: "4 meals",
            right: "2,500",
          },
        ]}
        footerLabel="New plan"
        onFooter={noop}
        onPick={noop}
        onClose={noop}
      />
    ),
  },
  "gc-photos": {
    coach: true,
    render: () => (
      <View style={page}>
        <ClientPhotosTabPresenter
          {...photosTab}
          state="ready"
          latest={set("l", "12 Dec")}
          rows={[set("a", "1 Nov")]}
          offline
        />
        <ClientPhotosTabPresenter
          {...photosTab}
          state="error"
          latest={null}
          rows={[]}
          offline={false}
        />
        <CoachPhotoTile photo={null} label="Front" height={90} radius={12} />
        <CompareStripRow
          strip={{
            weight: { from: "82.0", to: "79.5" },
            weightUnit: "kg",
            bodyFat: { from: "18", to: "16" },
            apart: { value: "6", unit: "wk" },
          }}
        />
      </View>
    ),
  },
  "gc-coaching": {
    coach: true,
    render: () => (
      <View style={page}>
        <CoachAvatar initials="EH" size={64} fontSize={22} />
        <Eyebrow>Your coach</Eyebrow>
        <WarnNote>Leaving stops your coach seeing new data.</WarnNote>
      </View>
    ),
  },
  "gc-p-button": {
    render: () => (
      <View style={page}>
        {(["athlete", "coach"] as const).map((mode) => (
          <View key={mode} style={{ ...row, gap: 30, paddingVertical: 16 }}>
            <PButton
              mode={mode}
              open={false}
              elapsed={null}
              shown={{ value: 0 } as never}
              onPress={noop}
            />
            <PButton
              mode={mode}
              open={false}
              elapsed="12:04"
              shown={{ value: 0 } as never}
              onPress={noop}
            />
            <PButton
              mode={mode}
              open
              elapsed={null}
              shown={{ value: 1 } as never}
              onPress={noop}
            />
          </View>
        ))}
      </View>
    ),
  },
  "gc-quick-athlete": { render: () => panel("athlete") },
  "gc-quick-coach": { coach: true, render: () => panel("coach") },
  "gc-quick-workouts": {
    render: () => (
      <View style={page}>
        {(["list", "failed", "none"] as const).map((state) => (
          <QuickActionsPanelPresenter
            key={state}
            mode="athlete"
            running={null}
            rows={[]}
            maxHeight={420}
            workouts={workouts(state)}
            open
          />
        ))}
      </View>
    ),
  },
  "gc-muscles": {
    render: () => (
      <View style={page}>
        <MuscleMap
          muscles={{
            accessibilityLabel: "Muscles",
            regions: [
              { slug: "quadriceps", intensity: 4 },
              { slug: "chest", intensity: 1 },
            ],
          }}
        />
      </View>
    ),
  },
  "gc-exercise-rows": {
    render: () => (
      <View style={page}>
        {[
          [false, false],
          [true, false],
          [false, true],
        ].map(([selected, disabled], i) => (
          <AddExerciseListItem
            key={i}
            exercise={{
              id: String(i),
              name: "Bench press",
              primary_muscles: [{ name: "chest" }],
            }}
            isSelected={!!selected}
            isDisabled={!!disabled}
            onToggle={noop}
            onInfo={noop}
          />
        ))}
        <ReorderButton onPress={noop} />
        <ReorderModeBar onDone={noop} />
        <ExerciseReorderHandle
          label="Bench press"
          position={1}
          total={2}
          onMove={noop}
        />
        <SemiCircleSlider
          minValue={1}
          maxValue={10}
          value={6}
          width={340}
          onValueChange={noop}
        />
      </View>
    ),
  },
  "gc-exercise-details": {
    render: () => (
      <View>
        <ExerciseDetailsModal
          exercise={{
            name: "Bench press",
            video_url: "https://example.test/v",
            description: "A press.",
            primary_muscles: [{ name: "chest" }],
            difficulty_level: "advanced",
          }}
        />
      </View>
    ),
  },
};
