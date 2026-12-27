import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { Pressable, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import type { OnboardingBenefit } from "@/domain/services/onboardingBenefits";

import { Btn, HeaderBar, IconBtn } from "@/ui/components/foundation";
import {
  ICON_COLOR_DEFAULT,
  IconBack,
  IconCheck,
  IconDumbbell,
  IconUsers,
  IconWifiOff,
} from "@/ui/components/icons";
import type {
  CoachClientBand,
  OnboardingIntentKey,
  OnboardingPath,
} from "@/domain/models/onboarding";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";
import { t } from "@persistence/i18n";
import { displayLocale } from "@/shared/utils/locale";

type IntentOption = {
  intent: OnboardingIntentKey;
  tier: string;
  title: string;
  body: string;
  /** What the option's plan gives, so each answer sells its whole plan. */
  bullets: readonly string[];
};

export const NUTRITION_ONBOARDING_OPTIONS: readonly IntentOption[] = [
  {
    intent: "nutrition_barcode",
    tier: "Free",
    get title() {
      return t("account:onboarding.barcode.title");
    },
    get body() {
      return t("account:onboarding.barcode.body");
    },
    get bullets() {
      return [
        t("account:onboarding.barcode.macros"),
        t("account:onboarding.barcode.scan"),
        t("account:onboarding.barcode.coachPlan"),
      ];
    },
  },
  {
    intent: "nutrition_meal_plans",
    tier: "Premium",
    get title() {
      return t("account:onboarding.ownMealPlans");
    },
    get body() {
      return t("account:onboarding.mealPlans.body");
    },
    get bullets() {
      return [
        t("account:onboarding.mealPlans.create"),
        t("account:onboarding.saveAnyWorkouts"),
        t("account:onboarding.trainTogether"),
      ];
    },
  },
  {
    intent: "nutrition_photo_estimate",
    tier: "Premium+",
    get title() {
      return t("account:onboarding.photo.title");
    },
    get body() {
      return t("account:onboarding.photo.body");
    },
    get bullets() {
      return [
        t("account:onboarding.photoOrText"),
        t("account:onboarding.recipeImport"),
        t("account:onboarding.photo.suite"),
      ];
    },
  },
  {
    intent: "nutrition_mealprint",
    tier: "Premium+",
    get title() {
      return t("account:onboarding.mealprint.title");
    },
    get body() {
      return t("account:onboarding.mealprint.body");
    },
    get bullets() {
      return [
        t("account:onboarding.mealprintSwaps"),
        t("account:onboarding.photoOrText"),
        t("account:onboarding.loadoutWorkouts"),
      ];
    },
  },
];

export const TRAINING_ONBOARDING_OPTIONS: readonly IntentOption[] = [
  {
    intent: "training_three_workouts",
    tier: "Free",
    get title() {
      return t("account:onboarding.three.title");
    },
    get body() {
      return t("account:onboarding.three.body");
    },
    get bullets() {
      return [
        t("account:onboarding.three.log"),
        t("account:onboarding.three.save"),
        t("account:onboarding.three.streaks"),
      ];
    },
  },
  {
    intent: "training_unlimited_workouts",
    tier: "Premium",
    get title() {
      return t("account:onboarding.unlimitedWorkouts");
    },
    get body() {
      return t("account:onboarding.unlimited.body");
    },
    get bullets() {
      return [
        t("account:onboarding.saveAnyWorkouts"),
        t("account:onboarding.trainTogether"),
        t("account:onboarding.ownMealPlans"),
      ];
    },
  },
  {
    intent: "training_loadout",
    tier: "Premium+",
    get title() {
      return t("account:onboarding.loadout.title");
    },
    get body() {
      return t("account:onboarding.loadout.body");
    },
    get bullets() {
      return [
        t("account:onboarding.loadoutWorkouts"),
        t("account:onboarding.loadout.food"),
        t("account:onboarding.loadout.together"),
      ];
    },
  },
];

/**
 * Copy for the confirmation screen shown in place of plan recommendation /
 * selection when the user already carries a paid entitlement at the end of
 * onboarding (a founding-offer grant applied server-side, or an admin
 * grant). Centralised as data so the presenter has no ad-hoc inline strings.
 */
export const ACCOUNT_ONLY_CONFIRMATION_COPY = {
  get eyebrow() {
    return t("account:onboarding.ready.eyebrow");
  },
  get title() {
    return t("account:onboarding.ready.title");
  },
  bodyWithExpiry: (tierDisplayName: string, expiresAtLabel: string) =>
    t("account:onboarding.ready.until", {
      plan: tierDisplayName,
      date: expiresAtLabel,
    }),
  bodyWithoutExpiry: (tierDisplayName: string) =>
    t("account:onboarding.ready.active", { plan: tierDisplayName }),
  get continueLabel() {
    return t("account:onboarding.continue");
  },
} as const;

export const OFFLINE_PLANS_COPY = {
  get eyebrow() {
    return t("account:onboarding.offline.eyebrow");
  },
  get title() {
    return t("account:onboarding.offline.title");
  },
  get body() {
    return t("account:onboarding.offline.body");
  },
  get hint() {
    return t("account:onboarding.offline.hint");
  },
  get finishLabel() {
    return t("account:onboarding.offline.finish");
  },
  get retryLabel() {
    return t("tryAgain");
  },
} as const;

export function StickyActions({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      paddingHorizontal={20}
      paddingTop={12}
      paddingBottom={insets.bottom + 12}
      borderTopWidth={1}
      borderColor="$border"
      backgroundColor="$bg"
      gap={8}
    >
      {children}
    </View>
  );
}

export function OnboardingWelcomePresenter({
  hasHealthStep = false,
  onBack,
  onContinue,
  onSkip,
}: {
  hasHealthStep?: boolean;
  /** Left out when this is the first page. */
  onBack?: () => void;
  onContinue: () => void;
  onSkip: () => void;
}) {
  const t = useT();
  const { color, pick } = usePalette();
  const insets = useSafeAreaInsets();
  const steps = [
    [
      t("account:onboarding.step.profile"),
      t("account:onboarding.step.profileBody"),
    ],
    ...(hasHealthStep
      ? [
          [
            t("account:onboarding.step.health"),
            t("account:onboarding.step.healthBody"),
          ],
        ]
      : []),
    [t("account:onboarding.step.role"), t("account:onboarding.step.roleBody")],
    [
      t("account:onboarding.step.habits"),
      t("account:onboarding.step.habitsBody"),
    ],
    [
      t("account:onboarding.step.nutrition"),
      t("account:onboarding.step.nutritionBody"),
    ],
    [t("account:onboarding.step.plan"), t("account:onboarding.step.planBody")],
  ];
  return (
    <View flex={1} paddingTop={insets.top} testID="onboarding-welcome">
      <View
        minHeight={48}
        paddingHorizontal={16}
        flexDirection="row"
        alignItems="center"
        justifyContent={onBack ? "space-between" : "flex-end"}
      >
        {onBack ? (
          <IconBtn
            icon={<IconBack size={18} />}
            tone="ghost"
            onPress={onBack}
            accessibilityLabel={t("back")}
            testID="onboarding-welcome-back"
          />
        ) : null}
        <Btn
          variant="ghost"
          tone="primary"
          size="md"
          onPress={onSkip}
          testID="onboarding-welcome-skip"
        >
          {t("account:onboarding.skipSetup")}
        </Btn>
      </View>
      <ScrollView contentContainerStyle={{ padding: 24, paddingBottom: 16 }}>
        <View alignItems="center" marginTop={16} marginBottom={20}>
          <Image
            source={require("../../../assets/icons/splash-icon-dark.png")}
            style={{ width: 96, height: 96 }}
            contentFit="contain"
            // The picture is one flat blue: light draws it in its own.
            tintColor={pick(undefined, color.$primaryLine)}
            accessibilityLabel={t("account:onboarding.logo")}
          />
        </View>
        <Text
          textAlign="center"
          color="$primaryText"
          fontSize={11}
          fontWeight="700"
          letterSpacing={1.6}
          textTransform="uppercase"
        >
          {t("account:onboarding.welcome")}
        </Text>
        <Text
          fontFamily="$display"
          fontSize={32}
          fontWeight="800"
          letterSpacing={-1}
          lineHeight={38}
          textAlign="center"
          color="$text"
          marginTop={8}
        >
          {t("account:onboarding.start")}
        </Text>
        <Text
          fontFamily="$body"
          fontSize={14}
          lineHeight={21}
          textAlign="center"
          color="$text2"
          marginTop={10}
        >
          {hasHealthStep
            ? t("account:onboarding.introWithHealth")
            : t("account:onboarding.intro")}
        </Text>
        <View marginTop={24} gap={12}>
          {steps.map(([title, description], index) => (
            <View
              key={title}
              flexDirection="row"
              gap={12}
              alignItems="flex-start"
            >
              <View
                width={22}
                height={22}
                borderRadius={6}
                backgroundColor="$surface3"
                alignItems="center"
                justifyContent="center"
              >
                <Text
                  fontFamily="$mono"
                  fontSize={12}
                  fontWeight="700"
                  color="$text2"
                >
                  {index + 1}
                </Text>
              </View>
              <View flex={1}>
                <Text
                  fontFamily="$display"
                  fontSize={14.5}
                  fontWeight="600"
                  color="$text"
                >
                  {title}
                </Text>
                <Text
                  fontFamily="$body"
                  fontSize={12.5}
                  color="$text3"
                  marginTop={1}
                >
                  {description}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
      <StickyActions>
        <Btn
          variant="filled"
          tone="primary"
          size="lg"
          full
          onPress={onContinue}
          testID="onboarding-welcome-continue"
        >
          {t("account:onboarding.continue")}
        </Btn>
      </StickyActions>
    </View>
  );
}

export function OnboardingRolePresenter({
  step,
  path,
  band,
  trainsSelf,
  onPathChange,
  onBandChange,
  onTrainsSelfChange,
  onBack,
  onContinue,
  onSkip,
}: {
  /** Which step this is, when it isn't the usual one. */
  step?: string;
  path: OnboardingPath | null;
  band: CoachClientBand | null;
  trainsSelf: boolean | null;
  onPathChange: (path: OnboardingPath) => void;
  onBandChange: (band: CoachClientBand) => void;
  onTrainsSelfChange: (trainsSelf: boolean) => void;
  onBack: () => void;
  onContinue: () => void;
  onSkip: () => void;
}) {
  const t = useT();
  const { color, pick } = usePalette();
  const insets = useSafeAreaInsets();
  const tile = (value: OnboardingPath, title: string, body: string) => {
    const selected = path === value;
    const coach = value === "coach";
    const accent = coach ? color.$accentTrainerText : color.$primaryText;
    const icon = pick(ICON_COLOR_DEFAULT, selected ? accent : color.$text2);
    return (
      <Pressable
        onPress={() => onPathChange(value)}
        accessibilityRole="radio"
        accessibilityLabel={title}
        accessibilityState={{ selected, checked: selected }}
        testID={`onboarding-role-${value}`}
      >
        <View
          padding={18}
          borderRadius={16}
          borderWidth={selected ? 2 : 1}
          borderColor={
            selected
              ? coach
                ? "$accentTrainerLine"
                : "$primaryLine"
              : pick("$border", "$border2")
          }
          backgroundColor={
            selected
              ? pick("$surface2", coach ? "$accentTrainerDim" : "$primaryDim")
              : "$cardRaised"
          }
          flexDirection="row"
          gap={12}
        >
          <View
            width={40}
            height={40}
            borderRadius={12}
            backgroundColor={
              selected
                ? coach
                  ? "$accentTrainerDim"
                  : "$primaryDim"
                : "$surface3"
            }
            alignItems="center"
            justifyContent="center"
          >
            {coach ? (
              <IconUsers size={20} color={icon} />
            ) : (
              <IconDumbbell size={20} color={icon} />
            )}
          </View>
          <View flex={1}>
            <Text
              fontFamily="$display"
              fontSize={17}
              fontWeight="700"
              color="$text"
            >
              {title}
            </Text>
            <Text
              fontFamily="$body"
              fontSize={12.5}
              lineHeight={18}
              color="$text2"
              marginTop={3}
            >
              {body}
            </Text>
          </View>
          {selected ? <IconCheck size={20} color={accent} /> : null}
        </View>
      </Pressable>
    );
  };
  return (
    <View flex={1} paddingTop={insets.top} testID="onboarding-role">
      <HeaderBar
        large
        titleNumberOfLines={2}
        eyebrow={step ?? t("account:onboarding.stepTwo")}
        title={t("account:onboarding.role.title")}
        leading={
          <IconBtn
            icon={<IconBack size={18} />}
            tone="ghost"
            onPress={onBack}
            accessibilityLabel={t("back")}
          />
        }
        trailing={
          <Btn variant="ghost" tone="primary" size="md" onPress={onSkip}>
            {t("account:onboarding.skip")}
          </Btn>
        }
      />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 4,
          gap: 12,
        }}
      >
        {tile(
          "athlete",
          t("account:onboarding.role.athlete"),
          t("account:onboarding.role.athleteBody"),
        )}
        {tile(
          "coach",
          t("account:onboarding.role.coach"),
          t("account:onboarding.role.coachBody"),
        )}
        {path === "coach" ? (
          <View
            padding={16}
            borderRadius={16}
            borderWidth={1}
            borderColor="$accentTrainerLine"
            backgroundColor="$surface"
          >
            <Text
              fontFamily="$display"
              fontSize={11}
              fontWeight="700"
              letterSpacing={1.4}
              textTransform="uppercase"
              color="$accentTrainerText"
              marginBottom={10}
            >
              {t("account:onboarding.role.clients")}
            </Text>
            <View flexDirection="row" gap={8} accessibilityRole="radiogroup">
              {(["1_5", "6_15", "16_30"] as const).map((value) => {
                const selected = value === band;
                return (
                  <Pressable
                    key={value}
                    onPress={() => onBandChange(value)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    testID={`onboarding-band-${value}`}
                    style={{ flex: 1 }}
                  >
                    <View
                      minHeight={44}
                      borderRadius={12}
                      borderWidth={1}
                      borderColor={selected ? "$accentTrainerLine" : "$border"}
                      backgroundColor={
                        selected ? "$accentTrainerDim" : "$surface2"
                      }
                      alignItems="center"
                      justifyContent="center"
                    >
                      <Text
                        color={selected ? "$accentTrainerText" : "$text2"}
                        fontWeight="700"
                      >
                        {value.replace("_", "–")}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
            <Text
              fontFamily="$display"
              fontSize={11}
              fontWeight="700"
              letterSpacing={1.4}
              textTransform="uppercase"
              color="$accentTrainerText"
              marginTop={16}
              marginBottom={10}
            >
              {t("account:onboarding.role.trainsSelf")}
            </Text>
            <View flexDirection="row" gap={8} accessibilityRole="radiogroup">
              {(
                [
                  [true, t("account:onboarding.role.yes")],
                  [false, t("account:onboarding.role.no")],
                ] as const
              ).map(([value, label]) => {
                const selected = value === trainsSelf;
                return (
                  <Pressable
                    key={label}
                    onPress={() => onTrainsSelfChange(value)}
                    accessibilityRole="radio"
                    accessibilityLabel={label}
                    accessibilityState={{ checked: selected }}
                    testID={`onboarding-trains-self-${value ? "yes" : "no"}`}
                    style={{ flex: 1 }}
                  >
                    <View
                      minHeight={44}
                      borderRadius={12}
                      borderWidth={1}
                      borderColor={selected ? "$accentTrainerLine" : "$border"}
                      backgroundColor={
                        selected ? "$accentTrainerDim" : "$surface2"
                      }
                      alignItems="center"
                      justifyContent="center"
                    >
                      <Text
                        color={selected ? "$accentTrainerText" : "$text2"}
                        fontWeight="700"
                      >
                        {label}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
            <Text fontSize={11.5} lineHeight={17} color="$text3" marginTop={10}>
              {t("account:onboarding.role.note")}
            </Text>
          </View>
        ) : null}
      </ScrollView>
      <StickyActions>
        <Btn
          variant="filled"
          tone={path === "coach" ? "trainer" : "primary"}
          size="lg"
          full
          disabled={
            !path || (path === "coach" && (!band || trainsSelf === null))
          }
          onPress={onContinue}
          testID="onboarding-role-continue"
        >
          {t("account:onboarding.continue")}
        </Btn>
      </StickyActions>
    </View>
  );
}

export function OnboardingIntentPresenter({
  step,
  kind,
  value,
  onChange,
  onBack,
  onContinue,
  onSkip,
}: {
  /** Which step this is, when it isn't the usual one. */
  step?: string;
  kind: "nutrition" | "training";
  value: OnboardingIntentKey;
  onChange: (intent: OnboardingIntentKey) => void;
  onBack: () => void;
  onContinue: () => void;
  onSkip: () => void;
}) {
  const t = useT();
  const { color, pick } = usePalette();
  const insets = useSafeAreaInsets();
  const nutrition = kind === "nutrition";
  const options = nutrition
    ? NUTRITION_ONBOARDING_OPTIONS
    : TRAINING_ONBOARDING_OPTIONS;
  return (
    <View flex={1} paddingTop={insets.top} testID={`onboarding-${kind}`}>
      <HeaderBar
        large
        titleNumberOfLines={nutrition ? 2 : 1}
        eyebrow={
          step ??
          (nutrition
            ? t("account:onboarding.stepFour")
            : t("account:onboarding.stepFive"))
        }
        title={
          nutrition
            ? t("account:onboarding.nutritionTitle")
            : t("account:onboarding.trainTitle")
        }
        sub={
          nutrition
            ? t("account:onboarding.nutritionSub")
            : t("account:onboarding.trainSub")
        }
        leading={
          <IconBtn
            icon={<IconBack size={18} />}
            tone="ghost"
            onPress={onBack}
            accessibilityLabel={t("back")}
          />
        }
        trailing={
          <Btn variant="ghost" tone="primary" size="md" onPress={onSkip}>
            {t("account:onboarding.skip")}
          </Btn>
        }
      />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 4,
          gap: 12,
        }}
        accessibilityRole="radiogroup"
      >
        {options.map((option) => {
          const selected = option.intent === value;
          return (
            <Pressable
              key={option.intent}
              onPress={() => onChange(option.intent)}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              testID={`onboarding-intent-${option.intent}`}
            >
              <View
                padding={16}
                borderRadius={16}
                borderWidth={selected ? 2 : 1}
                borderColor={
                  selected ? "$primaryLine" : pick("$border", "$border2")
                }
                backgroundColor={
                  selected ? pick("$surface2", "$primaryDim") : "$cardRaised"
                }
                flexDirection="row"
                gap={12}
              >
                <View
                  width={20}
                  height={20}
                  borderRadius={10}
                  borderWidth={2}
                  borderColor={
                    selected ? "$primaryLine" : pick("$border2", "$controlLine")
                  }
                  alignItems="center"
                  justifyContent="center"
                >
                  {selected ? (
                    <View
                      width={10}
                      height={10}
                      borderRadius={5}
                      backgroundColor="$primaryLine"
                    />
                  ) : null}
                </View>
                <View flex={1}>
                  <View
                    flexDirection="row"
                    alignItems="center"
                    gap={8}
                    flexWrap="wrap"
                  >
                    <Text
                      fontFamily="$display"
                      fontSize={16}
                      fontWeight="700"
                      color="$text"
                    >
                      {option.title}
                    </Text>
                    <View
                      borderRadius={999}
                      backgroundColor={
                        option.tier === "Premium+"
                          ? "$goldDim"
                          : option.tier === "Premium"
                            ? "$primaryDim"
                            : "$surface3"
                      }
                      paddingHorizontal={8}
                      paddingVertical={3}
                    >
                      <Text
                        fontSize={10}
                        fontWeight="700"
                        color={
                          option.tier === "Premium+"
                            ? "$goldText"
                            : option.tier === "Premium"
                              ? "$primaryText"
                              : "$text3"
                        }
                      >
                        {option.tier === "Free"
                          ? t("account:onboarding.freePlan")
                          : option.tier}
                      </Text>
                    </View>
                  </View>
                  <Text
                    fontSize={12.5}
                    lineHeight={18}
                    color="$text2"
                    marginTop={4}
                  >
                    {option.body}
                  </Text>
                  <View marginTop={8} gap={4}>
                    {option.bullets.map((bullet) => (
                      <View
                        key={bullet}
                        flexDirection="row"
                        alignItems="flex-start"
                        gap={6}
                      >
                        <View marginTop={2}>
                          <IconCheck
                            size={13}
                            color={
                              option.tier === "Premium+"
                                ? pick("#FACC15", color.$goldText)
                                : option.tier === "Premium"
                                  ? color.$primaryText
                                  : pick("#8B93A1", color.$text3)
                            }
                          />
                        </View>
                        <Text
                          flex={1}
                          fontSize={12}
                          lineHeight={17}
                          color="$text2"
                        >
                          {bullet}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              </View>
            </Pressable>
          );
        })}
        <Text
          fontSize={11.5}
          lineHeight={17}
          color="$text3"
          paddingHorizontal={4}
        >
          {t("account:onboarding.pickMost")}
        </Text>
      </ScrollView>
      <StickyActions>
        <Btn
          variant="filled"
          tone="primary"
          size="lg"
          full
          onPress={onContinue}
          testID={`onboarding-${kind}-continue`}
        >
          {t("account:onboarding.continue")}
        </Btn>
      </StickyActions>
    </View>
  );
}

/**
 * Replaces the recommendation / subscription-selection page for a user who
 * already carries a paid entitlement (account-only mode) — a founding-offer
 * grant applied server-side, or an admin grant, resolved via
 * `useMySubscription` before this page can render. No plan is offered: the
 * user already has one.
 */
export function OnboardingAccountConfirmationPresenter({
  tierDisplayName,
  expiresAt,
  benefits,
  onContinue,
}: {
  tierDisplayName: string;
  expiresAt: string | null;
  benefits: readonly OnboardingBenefit[];
  onContinue: () => void;
}) {
  const t = useT();
  const { color } = usePalette();
  const insets = useSafeAreaInsets();
  const expiresAtLabel = expiresAt
    ? new Date(expiresAt).toLocaleDateString(displayLocale("en-GB"), {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : null;
  return (
    <View
      flex={1}
      paddingTop={insets.top}
      testID="onboarding-account-confirmation"
    >
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          padding: 24,
        }}
      >
        <View alignItems="center" marginBottom={20}>
          <View
            width={64}
            height={64}
            borderRadius={32}
            backgroundColor="$primaryDim"
            alignItems="center"
            justifyContent="center"
          >
            <IconCheck size={32} color={color.$primaryText} />
          </View>
        </View>
        <Text
          textAlign="center"
          color="$primaryText"
          fontSize={11}
          fontWeight="700"
          letterSpacing={1.6}
          textTransform="uppercase"
        >
          {ACCOUNT_ONLY_CONFIRMATION_COPY.eyebrow}
        </Text>
        <Text
          fontFamily="$display"
          fontSize={28}
          fontWeight="800"
          letterSpacing={-1}
          lineHeight={34}
          textAlign="center"
          color="$text"
          marginTop={8}
        >
          {ACCOUNT_ONLY_CONFIRMATION_COPY.title}
        </Text>
        <Text
          fontFamily="$body"
          fontSize={14}
          lineHeight={21}
          textAlign="center"
          color="$text2"
          marginTop={10}
        >
          {expiresAtLabel
            ? ACCOUNT_ONLY_CONFIRMATION_COPY.bodyWithExpiry(
                tierDisplayName,
                expiresAtLabel,
              )
            : ACCOUNT_ONLY_CONFIRMATION_COPY.bodyWithoutExpiry(tierDisplayName)}
        </Text>
        <Text
          color="$text2"
          fontSize={14}
          lineHeight={21}
          textAlign="center"
          marginTop={12}
        >
          {t("account:onboarding.included")}
        </Text>
        <View gap={12} marginTop={24}>
          {benefits.map((benefit) => (
            <View
              key={benefit.title}
              backgroundColor="$surface"
              borderRadius={16}
              padding={16}
              flexDirection="row"
              gap={12}
            >
              <View paddingTop={2}>
                <IconCheck size={20} color={color.$primaryText} />
              </View>
              <View flex={1} gap={4}>
                <Text
                  color="$text"
                  fontFamily="$body"
                  fontSize={16}
                  fontWeight="700"
                >
                  {benefit.title}
                </Text>
                <Text
                  color="$text2"
                  fontFamily="$body"
                  fontSize={14}
                  lineHeight={21}
                >
                  {benefit.description}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
      <StickyActions>
        <Btn
          variant="filled"
          tone="primary"
          size="lg"
          full
          onPress={onContinue}
          testID="onboarding-account-confirmation-continue"
        >
          {ACCOUNT_ONLY_CONFIRMATION_COPY.continueLabel}
        </Btn>
      </StickyActions>
    </View>
  );
}

/**
 * The plan picker's offline state — the one onboarding page that genuinely
 * cannot work without a network, since plans and entitlements are both
 * server-owned.
 *
 * Everything else in the journey is local-first, so this degrades rather than
 * blocking: finish setup now and choose a plan later, or reconnect and retry.
 * Brad's call, 2026-09-07 — the alternative was walling the whole account off
 * behind "temporarily unavailable".
 *
 * Deliberately NOT an ErrorState: nothing has gone wrong with the account, and
 * "Finish setup" is a real, complete outcome rather than a way out of a fault.
 */
export function OnboardingOfflinePlansPresenter({
  onFinish,
  onRetry,
  onBack,
}: {
  onFinish: () => void;
  onRetry: () => void;
  onBack: () => void;
}) {
  const t = useT();
  const { color, pick, wash } = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <View flex={1} paddingTop={insets.top} testID="onboarding-offline-plans">
      <HeaderBar
        leading={
          <IconBtn
            icon={<IconBack size={18} />}
            tone="ghost"
            onPress={onBack}
            accessibilityLabel={t("back")}
          />
        }
      />
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          padding: 24,
        }}
      >
        <View alignItems="center" marginBottom={20}>
          <View
            width={64}
            height={64}
            borderRadius={32}
            backgroundColor={pick(
              "rgba(251,191,36,0.10)",
              wash("warning", 0.1),
            )}
            alignItems="center"
            justifyContent="center"
          >
            <IconWifiOff size={32} color={color.$warningText} />
          </View>
        </View>
        <Text
          textAlign="center"
          color="$warningText"
          fontSize={11}
          fontWeight="700"
          letterSpacing={1.6}
          textTransform="uppercase"
        >
          {OFFLINE_PLANS_COPY.eyebrow}
        </Text>
        <Text
          fontFamily="$display"
          fontSize={28}
          fontWeight="800"
          letterSpacing={-1}
          lineHeight={34}
          textAlign="center"
          color="$text"
          marginTop={8}
        >
          {OFFLINE_PLANS_COPY.title}
        </Text>
        <Text
          fontFamily="$body"
          fontSize={14}
          lineHeight={21}
          textAlign="center"
          color="$text2"
          marginTop={10}
        >
          {OFFLINE_PLANS_COPY.body}
        </Text>
        <Text
          fontFamily="$body"
          fontSize={13}
          lineHeight={20}
          textAlign="center"
          color="$text3"
          marginTop={12}
        >
          {OFFLINE_PLANS_COPY.hint}
        </Text>
      </ScrollView>
      <StickyActions>
        <Btn
          variant="filled"
          tone="primary"
          size="lg"
          full
          onPress={onFinish}
          testID="onboarding-offline-plans-finish"
        >
          {OFFLINE_PLANS_COPY.finishLabel}
        </Btn>
        <Btn
          variant="ghost"
          tone="primary"
          size="lg"
          full
          onPress={onRetry}
          testID="onboarding-offline-plans-retry"
        >
          {OFFLINE_PLANS_COPY.retryLabel}
        </Btn>
      </StickyActions>
    </View>
  );
}
