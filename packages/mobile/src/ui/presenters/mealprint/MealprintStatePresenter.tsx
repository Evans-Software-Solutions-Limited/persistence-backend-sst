import { Text, View } from "@tamagui/core";
import { CalendarCheck, SearchX } from "lucide-react-native";
import { Btn } from "@/ui/components/foundation";
import {
  IconBolt,
  IconClock,
  IconTarget,
  IconWifiOff,
} from "@/ui/components/icons";
import { BigIcon, MealprintPage } from "./MealprintChrome";
import { t } from "@persistence/i18n";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <MealprintStatePresenter> — canvas N27 (PER-134): one layout for offline,
 * the daily limit, no match, a full day and Mealprint being unavailable.
 * `no_target` (no calorie target yet) is not on the canvas; it uses the same
 * layout. Pure.
 */

export type MealprintState =
  | "offline"
  | "cap"
  | "none"
  | "full"
  | "down"
  | "no_target";

type StateCopy = {
  title: string;
  body: string;
  primary: string | null;
  secondary: string;
  amber: boolean;
};

export const MEALPRINT_STATE_COPY: Readonly<Record<MealprintState, StateCopy>> =
  {
    offline: {
      get title() {
        return t("fuel:mealprintState.offline.title");
      },
      get body() {
        return t("fuel:mealprintState.offline.body");
      },
      primary: null,
      get secondary() {
        return t("fuel:mealprintState.offline.secondary");
      },
      amber: true,
    },
    cap: {
      get title() {
        return t("fuel:mealprintState.cap.title");
      },
      get body() {
        return t("fuel:mealprint.failure.cap");
      },
      primary: null,
      get secondary() {
        return t("close");
      },
      amber: true,
    },
    none: {
      get title() {
        return t("fuel:mealprintState.none.title");
      },
      get body() {
        return t("fuel:mealprintState.none.body");
      },
      get primary() {
        return t("fuel:mealprintState.none.primary");
      },
      get secondary() {
        return t("close");
      },
      amber: false,
    },
    full: {
      get title() {
        return t("fuel:mealprintState.full.title");
      },
      get body() {
        return t("fuel:mealprintState.full.body");
      },
      primary: null,
      get secondary() {
        return t("close");
      },
      amber: false,
    },
    down: {
      get title() {
        return t("fuel:mealprintState.down.title");
      },
      get body() {
        return t("fuel:mealprint.failure.down");
      },
      get primary() {
        return t("tryAgain");
      },
      get secondary() {
        return t("close");
      },
      amber: true,
    },
    no_target: {
      get title() {
        return t("fuel:mealprintState.noTarget.title");
      },
      get body() {
        return t("fuel:mealprintState.noTarget.body");
      },
      get primary() {
        return t("fuel:mealprintHome.setTarget");
      },
      get secondary() {
        return t("close");
      },
      amber: false,
    },
  };

export type MealprintStateProps = {
  state: MealprintState;
  onBack: () => void;
  /** "Edit request" / "Try again" / "Set calorie target" — only for the states that have one. */
  onPrimary: () => void;
  onSecondary: () => void;
  testID?: string;
};

function StateIcon({ state }: { state: MealprintState }) {
  const { color } = usePalette();
  const colour = MEALPRINT_STATE_COPY[state].amber
    ? color.$warningText
    : color.$text2;
  switch (state) {
    case "offline":
      return <IconWifiOff size={36} color={colour} />;
    case "cap":
      return <IconClock size={36} color={colour} />;
    case "none":
      return <SearchX size={36} color={colour} />;
    case "full":
      return <CalendarCheck size={36} color={colour} />;
    case "no_target":
      return <IconTarget size={36} color={colour} />;
    default:
      return <IconBolt size={36} color={colour} />;
  }
}

export function MealprintStatePresenter({
  state,
  onBack,
  onPrimary,
  onSecondary,
  testID = "mealprint-state",
}: MealprintStateProps) {
  // Re-renders when the language changes: the copy getters read it.
  useT();
  const copy = MEALPRINT_STATE_COPY[state];
  return (
    <MealprintPage
      testID={`${testID}-${state}`}
      scroll={false}
      title={t("fuel:mealprint.name")}
      onBack={onBack}
      backTestID={`${testID}-back`}
      footer={
        <>
          {copy.primary ? (
            <Btn
              variant="filled"
              tone="primary"
              size="lg"
              full
              onPress={onPrimary}
              testID={`${testID}-primary`}
            >
              {copy.primary}
            </Btn>
          ) : null}
          <Btn
            variant="outline"
            tone="primary"
            size="lg"
            full
            onPress={onSecondary}
            testID={`${testID}-secondary`}
          >
            {copy.secondary}
          </Btn>
        </>
      }
    >
      <View alignItems="center">
        <BigIcon marginTop={120} tone={copy.amber ? "amber" : "neutral"}>
          <StateIcon state={state} />
        </BigIcon>
        <Text
          marginTop={28}
          fontFamily="$display"
          fontSize={26}
          lineHeight={32}
          fontWeight="800"
          letterSpacing={-0.5}
          color="$text"
          textAlign="center"
          accessibilityRole="header"
        >
          {copy.title}
        </Text>
        <Text
          marginTop={10}
          maxWidth={320}
          fontFamily="$body"
          fontSize={14}
          lineHeight={20}
          color="$text2"
          textAlign="center"
        >
          {copy.body}
        </Text>
      </View>
    </MealprintPage>
  );
}
