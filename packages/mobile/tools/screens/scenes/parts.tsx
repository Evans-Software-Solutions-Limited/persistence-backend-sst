import { View } from "react-native";

import { FeatureGatePrompt } from "@/ui/components/subscription/FeatureGatePrompt";
import {
  NotTranslatedLine,
  TranslationLine,
} from "@/ui/components/translation/TranslationLine";
import {
  TranslationOffLine,
  TranslationPrompt,
} from "@/ui/components/translation/TranslationPrompt";
import { buildMilestoneTiers } from "@/ui/containers/buildMilestoneTiers";
import { ConsentSheet } from "@/ui/presenters/ConsentSheet";
import { HealthSettingsPresenter } from "@/ui/presenters/HealthSettingsPresenter";
import { MilestonesRowPresenter } from "@/ui/presenters/MilestonesRowPresenter";
import { ModeSwitchCardPresenter } from "@/ui/presenters/ModeSwitchCardPresenter";
import { TogetherAthleteAvatar } from "@/ui/presenters/TogetherAthleteAvatar";
import { TogetherBtn } from "@/ui/presenters/TogetherBtn";
import { TogetherPill } from "@/ui/presenters/TogetherPill";
import { TogetherProbePresenter } from "@/ui/presenters/TogetherProbePresenter";
import { TogetherSwitch } from "@/ui/presenters/TogetherSwitch";
import { WorkoutRatingPresenter } from "@/ui/presenters/WorkoutRatingPresenter";
import { CoachFormsSection } from "@/ui/presenters/athleteForms/CoachFormsSection";
import { ChatTranslationSheet } from "@/ui/presenters/chat/ChatTranslationSheet";
import { FuelLogSummaryPresenter } from "@/ui/presenters/fuel/FuelLogSummaryPresenter";
import { PlanTargetSummaryPresenter } from "@/ui/presenters/fuel/plans/PlanTargetSummaryPresenter";
import {
  AddPhotosButton,
  EmptyPhotoRow,
  PhotoRow,
} from "@/ui/presenters/progressPhotos/PhotoTile";
import { TurnOffTranslationSheet } from "@/ui/presenters/translation/TurnOffTranslationSheet";
import {
  Eyebrow,
  IconButton,
  KeyValueRow,
  LiftRow,
  NavRow,
  SectionHead,
  Strip,
} from "@/ui/presenters/you/youKit";
import { IconPlus } from "@/ui/components/icons";
import * as theme from "@/ui/theme";
import type { Palette } from "@/ui/theme/palette";
import type { Scene } from ".";

const noop = () => undefined;
const page = { padding: 16, gap: 12 } as const;
const row = {
  flexDirection: "row",
  flexWrap: "wrap",
  alignItems: "center",
  gap: 10,
} as const;

/** A base from before light mode has no `usePalette`, and asks for none. */
const usePalette = (theme as unknown as { usePalette?: () => Palette })
  .usePalette;

function Milestones() {
  const palette = usePalette?.();
  const tiers = buildMilestoneTiers(
    [1, 2, 4, 8].map((threshold) => ({
      category: "streak",
      requirements: { streak_type: "workout_streak", threshold },
    })) as never,
    palette as Palette,
  );
  return (
    <View style={page}>
      <MilestonesRowPresenter tiers={tiers} />
    </View>
  );
}

const health = {
  provider: "apple_health",
  isAvailable: true,
  isReading: false,
  isRequesting: false,
  stepsToday: 6400,
  heartRateLatest: 58,
  onBack: noop,
  onConnect: noop,
  onInstallProvider: noop,
} as const;

const fuel = {
  eatenKcal: 1500,
  targetKcal: 2200,
  eatenProteinG: 110,
  eatenCarbsG: 150,
  eatenFatG: 60,
  macros: [
    { label: "Protein", eatenG: 110, targetG: 160, color: "#34D399" },
    { label: "Carbs", eatenG: 150, targetG: 220, color: "#22D3EE" },
    { label: "Fat", eatenG: 90, targetG: 70, color: "#FB923C" },
  ],
  noTarget: false,
  onOpenTargets: noop,
} as const;

const plan = (state: "to_plan" | "over" | "on_target", planned: number) => (
  <PlanTargetSummaryPresenter
    comparison={{
      state,
      targetKcal: 2200,
      plannedKcal: planned,
      toPlanKcal: 2200 - planned,
    }}
    planned={{ proteinG: 110, carbsG: 150, fatG: 60 }}
    macros={[
      {
        key: "protein",
        label: "Protein",
        letter: "P",
        plannedG: 110,
        targetG: 160,
      },
      {
        key: "carbs",
        label: "Carbs",
        letter: "C",
        plannedG: 150,
        targetG: 220,
      },
      { key: "fat", label: "Fat", letter: "F", plannedG: 60, targetG: 70 },
    ]}
  />
);

const formCard = (id: string, tone: "late" | "normal") => ({
  requestId: id,
  title: "Weekly check-in",
  due: { tone, text: tone === "late" ? "2 days late" : "Due Friday" },
  detail: "12 questions",
  started: false,
});

const doneRow = (id: string, over: object) => ({
  requestId: id,
  title: "Check-in",
  subtitle: "Monday",
  waiting: false,
  closed: false,
  missed: false,
  paused: false,
  opens: false,
  ...over,
});

const photos = (["Front", "Side", "Back"] as const).map((pose) => ({
  pose,
  uri: "x",
  cacheKey: pose,
}));

export const partsScenes: Record<string, Scene> = {
  "parts-gate": {
    render: () => (
      <View style={page}>
        <FeatureGatePrompt
          feature={"ai_coach" as never}
          featureDisplayName="AI Coach"
          currentTier={"free" as never}
          upgradeTo={"premium" as never}
          upgradePriceMonthly={9.99}
          onUpgrade={noop}
          onDismiss={noop}
        />
        <FeatureGatePrompt
          feature={"ai_coach" as never}
          featureDisplayName="AI Coach"
          currentTier={"premium" as never}
          upgradeTo={null}
          upgradePriceMonthly={null}
          onUpgrade={noop}
        />
      </View>
    ),
  },
  "parts-translation": {
    render: () => (
      <View style={page}>
        <NotTranslatedLine ruled testID="a" />
        <TranslationLine
          ruled
          line={{ kind: "translated", from: "de", showsOriginal: false }}
          onToggleOriginal={noop}
          onOptions={noop}
          testID="b"
          actionTestID="c"
        />
        <TranslationPrompt
          title="Translate this chat?"
          body="Messages are sent to be translated."
          onTurnOn={noop}
          onNotNow={noop}
        />
        <TranslationPrompt
          title="Translate?"
          body="Above Send."
          onTurnOn={noop}
        />
        <TranslationOffLine onTurnOn={noop} />
      </View>
    ),
  },
  "parts-translation-sheet": {
    render: () => (
      <ChatTranslationSheet
        visible
        from="de"
        name="Alex"
        showsOriginal={false}
        onClose={noop}
        onToggleOriginal={noop}
        onCopy={noop}
        onReport={noop}
      />
    ),
  },
  "parts-turn-off-sheet": {
    render: () => (
      <TurnOffTranslationSheet visible onTurnOff={noop} onClose={noop} />
    ),
  },
  "parts-consent-sheet": {
    render: () => (
      <ConsentSheet
        visible
        onClose={noop}
        onConfirm={noop}
        isSubmitting={false}
        eyebrow="Sharing"
        title="Share your data"
        agree="I agree"
        confirmLabel="Share"
        dismissLabel="Not now"
        error="That didn't save."
        testIDPrefix="x"
      >
        {null}
      </ConsentSheet>
    ),
  },
  "parts-health": {
    render: () => (
      <HealthSettingsPresenter
        {...health}
        permissionStatus={
          {
            steps: "denied",
            calories: "undetermined",
          } as never
        }
      />
    ),
  },
  "parts-health-connected": {
    render: () => (
      <HealthSettingsPresenter
        {...health}
        permissionStatus={
          {
            steps: "granted",
            calories: "granted",
            bodyWeight: "denied",
          } as never
        }
      />
    ),
  },
  "parts-milestones": { render: () => <Milestones /> },
  "parts-mode-switch": {
    render: () => (
      <View style={page}>
        <ModeSwitchCardPresenter mode="athlete" onSwitch={noop} />
        <ModeSwitchCardPresenter mode="coach" clientCount={3} onSwitch={noop} />
      </View>
    ),
  },
  "parts-together": {
    render: () => (
      <View style={page}>
        {[false, true].map((selected) => (
          <View key={String(selected)} style={row}>
            {(["primary", "info", "success", "gold", "neutral"] as const).map(
              (tone) => (
                <TogetherAthleteAvatar
                  key={tone}
                  name="Sam Lee"
                  size={36}
                  tone={tone}
                  selected={selected}
                />
              ),
            )}
            <TogetherAthleteAvatar name="" />
          </View>
        ))}
        {(["primary", "soft", "ghost", "quiet", "ember"] as const).map((v) => (
          <TogetherBtn key={v} variant={v} onPress={noop}>
            {v}
          </TogetherBtn>
        ))}
        <View style={row}>
          <TogetherPill icon={<IconPlus size={14} />} onPress={noop}>
            Invite
          </TogetherPill>
          <TogetherPill
            tone="primary"
            icon={<IconPlus size={14} />}
            onPress={noop}
          >
            Start
          </TogetherPill>
          <TogetherSwitch value onValueChange={noop} accessibilityLabel="a" />
          <TogetherSwitch
            value={false}
            onValueChange={noop}
            accessibilityLabel="b"
          />
        </View>
      </View>
    ),
  },
  "parts-probe": {
    render: () => (
      <TogetherProbePresenter
        engine="hermes"
        platform="ios"
        osVersion="18"
        devBuild
        backend="native"
        progress="Running"
        error="It failed"
        report={null}
        onRun={noop}
        onShare={noop}
        onToggleBackend={noop}
      />
    ),
  },
  "parts-rating": {
    render: () => (
      <WorkoutRatingPresenter
        initialRating={7}
        group={[
          { id: "a", name: "You", own: true },
          { id: "b", name: "Alex", own: false, tone: "info" },
        ]}
        onSubmit={noop}
        onBack={noop}
        onDiscard={noop}
      />
    ),
  },
  "parts-forms": {
    render: () => (
      <View style={page}>
        <CoachFormsSection
          toFill={[formCard("a", "late"), formCard("b", "normal")] as never}
          done={[
            doneRow("c", { waiting: true }),
            doneRow("d", { missed: true }),
            doneRow("e", { opens: true }),
          ]}
          hasPast
          offlineNote="You're offline."
          onOpen={noop}
          onOpenPast={noop}
          onOpenPastList={noop}
          onDismiss={noop}
        />
      </View>
    ),
  },
  "parts-fuel": {
    render: () => (
      <View style={page}>
        <FuelLogSummaryPresenter {...fuel} />
        <FuelLogSummaryPresenter {...fuel} eatenKcal={2600} />
      </View>
    ),
  },
  "parts-plan": {
    render: () => (
      <View style={page}>
        {plan("to_plan", 1500)}
        {plan("over", 2600)}
        {plan("on_target", 2180)}
      </View>
    ),
  },
  "parts-photos": {
    render: () => (
      <View style={page}>
        <PhotoRow photos={photos} dateLabel="1 Dec" onOpen={noop} />
        <EmptyPhotoRow />
        <AddPhotosButton onPress={noop} />
      </View>
    ),
  },
  "parts-you-kit": {
    render: () => (
      <View style={page}>
        <View style={row}>
          <IconButton label="a" onPress={noop}>
            {null}
          </IconButton>
          <IconButton label="b" tint="primary" onPress={noop}>
            {null}
          </IconButton>
        </View>
        <Eyebrow>Eyebrow</Eyebrow>
        <SectionHead title="Lifts" link={{ label: "All", onPress: noop }} />
        <NavRow title="History" subtitle="All sessions" onPress={noop} />
        <Strip
          items={[
            { value: "12", label: "Sessions" },
            { value: "4", label: "Records" },
          ]}
        />
        <LiftRow
          lift={{
            key: "a",
            rank: "1",
            name: "Squat",
            detail: "5 x 5",
            value: "140 kg",
            gold: true,
          }}
        />
        <KeyValueRow label="Volume" value="+4%" good />
      </View>
    ),
  },
};
