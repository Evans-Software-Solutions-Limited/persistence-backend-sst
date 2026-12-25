/**
 * SessionHeader — active-session header.
 *
 * The app's header row (PER-242) with a chevron-down minimise button, the
 * workout name over a live mono elapsed timer, and "End". Elapsed time is wall-clock
 * derived from `startedAt` (survives backgrounding) — the 1s interval only
 * drives re-render.
 *
 * The minimise button leaves the session running, carried
 * by the P in the tab bar (STORY-002 AC 2.4); the End pill opens the end-confirm
 * flow (STORY-002 AC 2.5 → STORY-005).
 *
 * Spec: specs/05-active-session/requirements.md STORY-002
 *       ~/Downloads/handoff/design-source/screens/active-workout.jsx:16–42
 */
import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import {
  HEADER_MAX_FONT_SCALE,
  HeaderBackButton,
  HeaderBar,
  HeaderTextButton,
} from "@/ui/components/foundation/HeaderBar";
import { useStyles } from "./styles";
import { IconTimer } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { sessionDisplayName } from "@/domain/services/sessionService";
import { usePalette } from "@/ui/theme/ColourMode";

export type SessionHeaderProps = {
  /** ISO timestamp the session started. Used to drive the live counter. */
  startedAt: string;
  /** Display name shown centred. */
  sessionName: string;
  /** Leave the session running and go back to the app. */
  onMinimize: () => void;
  /** Open the end-confirm flow. */
  onEnd: () => void;
  /** Override clock for tests. */
  clock?: () => number;
};

const formatDuration = (seconds: number): string => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }
  return `${m}:${s.toString().padStart(2, "0")}`;
};

export function SessionHeader(props: SessionHeaderProps) {
  const styles = useStyles();
  const { color } = usePalette();
  const t = useT();
  const clock = props.clock ?? (() => Date.now());
  const startedAtMs = Date.parse(props.startedAt);
  const computeElapsed = () =>
    Number.isFinite(startedAtMs)
      ? Math.max(0, Math.floor((clock() - startedAtMs) / 1000))
      : 0;

  const [elapsed, setElapsed] = useState(computeElapsed);

  useEffect(() => {
    const id = setInterval(() => setElapsed(computeElapsed()), 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.startedAt]);

  return (
    <HeaderBar
      testID="session-header"
      leading={
        <HeaderBackButton
          kind="minimise"
          onPress={props.onMinimize}
          label={t("train:session.header.minimise")}
          testID="session-minimize"
        />
      }
      title={
        <View style={styles.centerSection}>
          <Text
            style={styles.workoutName}
            numberOfLines={1}
            maxFontSizeMultiplier={HEADER_MAX_FONT_SCALE}
          >
            {sessionDisplayName(props.sessionName)}
          </Text>
          <View style={styles.timerSection}>
            <IconTimer size={11} color={color.$primaryText} />
            <Text
              style={styles.timer}
              maxFontSizeMultiplier={HEADER_MAX_FONT_SCALE}
              testID="session-header-elapsed"
            >
              {formatDuration(elapsed)}
            </Text>
          </View>
        </View>
      }
      trailing={
        <HeaderTextButton
          label={t("train:session.header.end")}
          tone="quiet"
          onPress={props.onEnd}
          accessibilityLabel={t("train:session.header.endWorkout")}
          testID="session-end"
        />
      }
    />
  );
}
