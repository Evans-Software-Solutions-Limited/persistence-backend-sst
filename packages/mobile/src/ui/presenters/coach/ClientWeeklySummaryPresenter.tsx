import type { ReactNode } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import {
  IconClock,
  IconMessage,
  IconSparkles,
  iconDefaults,
} from "@/ui/components/icons";
import {
  STATUS_WORDS,
  type SummaryLineView,
  type WeeklySummaryView,
} from "@/domain/services/coachWeeklySummary.service";
import type { WeeklySummaryStatus } from "@/domain/models/coachWeeklySummary";
import { SectionShell } from "@/ui/presenters/coach/ClientSectionsPresenters";
import { ActPill } from "@/ui/presenters/coach/ClientOverviewRowsPresenter";
import { useT } from "@/ui/hooks/useT";
import { aroundPlaceholder } from "./aroundPlaceholder";
import { fitWord } from "@/shared/utils/fitWord";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * PER-128: the coach's AI weekly summary on iPhone. Pure.
 *
 * - `overview` (C3 Overview slot): PER-190 (C3b) the violet sparkle
 *   eyebrow "AI weekly summary · 21–27 Oct" with "Updated 3h ago", the
 *   headline, one line per area with its dot and "Worth a check-in:" with
 *   "Ask Sam", which opens the message thread. In the client's first week,
 *   the C10n section: when the first summary comes.
 * - `row` (C8c expanded client row): the violet-tinted box with the headline
 *   and the compact area lines.
 *
 * No Generate or Regenerate button: the server makes the summary when the
 * client is read (Brad, 29 Nov; PER-156, cost control), though C3b draws one.
 */

export type WeeklySummaryPlace = "overview" | "row";

const DOT: Record<WeeklySummaryStatus, string> = {
  good: "$successLine",
  check: "$warningLine",
  info: "$accentTrainerLine",
};

export function ClientWeeklySummaryPresenter(p: {
  place: WeeklySummaryPlace;
  view: WeeklySummaryView;
  clientFirst: string;
  onRetry: () => void;
  /** PER-190: "Ask Sam" on the Overview opens the message thread. */
  onAsk?: () => void;
}) {
  const { color, wash } = usePalette();
  const t = useT();
  const id = p.place === "row" ? "row-ai-summary" : "ai-summary";
  const body = <Body {...p} id={id} />;
  if (p.place === "row") {
    return (
      <View
        backgroundColor={wash("accentTrainer", 0.06)}
        borderRadius={14}
        paddingTop={10}
        paddingHorizontal={12}
        paddingBottom={12}
        gap={6}
        accessibilityLabel={t("coach:summary.title")}
        testID={`section-${id}`}
      >
        {body}
      </View>
    );
  }
  const v = p.view;
  // C10n: the first week keeps the plain section title.
  if (v.kind === "firstWeek")
    return (
      <SectionShell id={id} title={t("coach:summary.title")}>
        {body}
      </SectionShell>
    );
  const range = v.kind === "ready" ? v.range : null;
  return (
    <View gap={10} testID={`section-${id}`}>
      <View flexDirection="row" alignItems="center" gap={8}>
        <IconSparkles
          {...iconDefaults({ size: 16 })}
          color={color.$accentTrainerText}
        />
        <Text
          flex={1}
          fontFamily="$body"
          fontWeight="600"
          fontSize={11}
          lineHeight={14}
          letterSpacing={2.6}
          textTransform="uppercase"
          color="$accentTrainerText"
          accessibilityRole="header"
          testID={`section-${id}-title`}
        >
          {range
            ? t("coach:summary.titleRange", { range })
            : t("coach:summary.title")}
        </Text>
        {v.kind === "ready" && v.updated ? (
          <Text
            fontFamily="$body"
            fontSize={11}
            color="$text3"
            testID={`section-${id}-updated`}
          >
            {v.updated}
          </Text>
        ) : null}
      </View>
      {body}
    </View>
  );
}

function Line(p: { children: ReactNode; testID: string }) {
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

function Body(p: {
  id: string;
  place: WeeklySummaryPlace;
  view: WeeklySummaryView;
  clientFirst: string;
  onRetry: () => void;
  onAsk?: () => void;
}) {
  const { color } = usePalette();
  const t = useT();
  const v = p.view;
  const at = (s: string) => `section-${p.id}-${s}`;
  switch (v.kind) {
    case "loading":
      return (
        <View
          gap={8}
          accessibilityState={{ busy: true }}
          accessibilityLabel={t("coach:summary.loading")}
          testID={at("loading")}
        >
          <Bars />
        </View>
      );
    case "generating":
      return (
        <View
          gap={8}
          accessibilityState={{ busy: true }}
          testID={at("generating")}
        >
          <Text
            fontFamily="$body"
            fontWeight="500"
            fontSize={p.place === "row" ? 13 : 15}
            lineHeight={p.place === "row" ? 18 : 22}
            color="$text2"
          >
            {t("coach:summary.generating")}
          </Text>
          <Bars />
        </View>
      );
    case "firstWeek": {
      const { firstOn } = v;
      const around = firstOn
        ? aroundPlaceholder(
            (date) =>
              p.place === "overview"
                ? t("coach:summary.firstWeekOn", { name: p.clientFirst, date })
                : t("coach:summary.tooEarlyOn", { date }),
            firstOn,
          )
        : null;
      return (
        <View flexDirection="row" gap={10} testID={at("first-week")}>
          <IconClock
            {...iconDefaults({ size: 18 })}
            color={color.$accentTrainerText}
          />
          <Text
            flex={1}
            fontFamily="$body"
            fontSize={13.5}
            lineHeight={19}
            color="$text2"
          >
            {around ? (
              <>
                {around.before}
                <Text fontWeight="600" color="$text">
                  {firstOn}
                </Text>
                {around.after}
              </>
            ) : p.place === "overview" ? (
              t("coach:summary.firstWeek", { name: p.clientFirst })
            ) : (
              t("coach:summary.tooEarly")
            )}
          </Text>
        </View>
      );
    }
    case "empty":
      return <Line testID={at("empty")}>{t("coach:summary.empty")}</Line>;
    case "unavailable":
      return (
        <View gap={6}>
          <Line testID={at("unavailable")}>
            {t("coach:summary.unavailable")}
          </Line>
          <Retry onPress={p.onRetry} testID={at("retry")} />
        </View>
      );
    case "refused":
      return (
        <Line testID={at("refused")}>
          {t("coach:summary.denied", { name: p.clientFirst })}
        </Line>
      );
    case "error":
      return (
        <View gap={6}>
          <Line testID={at("error")}>
            {v.offline
              ? t("coach:summary.offline", { name: p.clientFirst })
              : t("coach:summary.failed", { name: p.clientFirst })}
          </Line>
          <Retry onPress={p.onRetry} testID={at("retry")} />
        </View>
      );
    case "ready":
      return p.place === "row" ? (
        <RowSummary view={v} clientFirst={p.clientFirst} id={p.id} />
      ) : (
        <OverviewSummary
          view={v}
          clientFirst={p.clientFirst}
          id={p.id}
          onAsk={p.onAsk}
        />
      );
  }
}

type Ready = Extract<WeeklySummaryView, { kind: "ready" }>;

function OfflineLine(p: { at: string | null; id: string }) {
  const t = useT();
  if (!p.at) return null;
  return (
    <Line testID={`section-${p.id}-offline`}>
      {t("coach:clientPage.offlineAsOf", { time: p.at })}
    </Line>
  );
}

/** C3b: headline, the area grid, "Worth a check-in" and "Ask Sam". */
function OverviewSummary(p: {
  view: Ready;
  clientFirst: string;
  id: string;
  onAsk?: () => void;
}) {
  const { color } = usePalette();
  const t = useT();
  const v = p.view;
  return (
    <View gap={10} testID={`section-${p.id}-ready`}>
      <OfflineLine at={v.offlineAsOf} id={p.id} />
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={17}
        lineHeight={25}
        letterSpacing={-0.2}
        color="$text"
        testID={`section-${p.id}-headline`}
      >
        {v.headline}
      </Text>
      {v.lines.length > 0 ? (
        <View
          accessibilityRole="list"
          accessibilityLabel={t("coach:summary.byArea", {
            name: p.clientFirst,
          })}
        >
          {v.lines.map((line) => (
            <AreaRow key={line.area} line={line} id={p.id} />
          ))}
        </View>
      ) : null}
      {v.ask ? (
        <View
          flexDirection="row"
          gap={8}
          alignItems="flex-start"
          testID={`section-${p.id}-ask`}
        >
          <View marginTop={2}>
            <IconMessage
              {...iconDefaults({ size: 14 })}
              color={color.$accentTrainerText}
            />
          </View>
          <Text
            flex={1}
            fontFamily="$body"
            fontWeight="500"
            fontSize={13}
            lineHeight={18}
            color="$text"
          >
            <Text color="$accentTrainerText">{t("coach:summary.worth")}</Text>{" "}
            {v.ask}
          </Text>
        </View>
      ) : null}
      {v.ask && p.onAsk ? (
        <View flexDirection="row">
          <ActPill
            label={t("coach:summary.ask", { name: p.clientFirst })}
            icon={
              <IconMessage
                {...iconDefaults({ size: 14 })}
                color={color.$accentTrainerBright}
              />
            }
            onPress={p.onAsk}
            accessibilityLabel={t("coach:summary.askLabel", {
              name: p.clientFirst,
            })}
            testID={`section-${p.id}-ask-button`}
          />
        </View>
      ) : null}
    </View>
  );
}

function AreaRow(p: { line: SummaryLineView; id: string }) {
  const { line } = p;
  return (
    <View
      flexDirection="row"
      gap={10}
      alignItems="flex-start"
      paddingVertical={7}
      borderBottomWidth={1}
      borderBottomColor="$border"
      accessibilityLabel={`${line.label}, ${STATUS_WORDS[line.status]}: ${line.text}`}
      testID={`section-${p.id}-area-${line.area}`}
    >
      <View
        width={8}
        height={8}
        borderRadius={9999}
        marginTop={5}
        backgroundColor={DOT[line.status]}
        testID={`section-${p.id}-dot-${line.area}-${line.status}`}
      />
      <Text
        width={74}
        fontFamily="$body"
        fontWeight="600"
        fontSize={10}
        lineHeight={16}
        letterSpacing={1.4}
        textTransform="uppercase"
        color="$text3"
        {...fitWord(line.label)}
      >
        {line.label}
      </Text>
      <Text
        flex={1}
        fontFamily="$body"
        fontSize={13}
        lineHeight={18}
        color="$text2"
      >
        {line.text}
      </Text>
    </View>
  );
}

/** C8c: the headline and the compact area lines in the tinted box. */
function RowSummary(p: { view: Ready; clientFirst: string; id: string }) {
  const v = p.view;
  return (
    <View testID={`section-${p.id}-ready`}>
      <OfflineLine at={v.offlineAsOf} id={p.id} />
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={14.5}
        lineHeight={20}
        color="$text"
        marginBottom={6}
        testID={`section-${p.id}-headline`}
      >
        {v.headline}
      </Text>
      {v.lines.map((line) => (
        <View
          key={line.area}
          flexDirection="row"
          gap={8}
          paddingVertical={4}
          accessibilityLabel={`${line.label}, ${STATUS_WORDS[line.status]}: ${line.text}`}
          testID={`section-${p.id}-area-${line.area}`}
        >
          <View
            width={7}
            height={7}
            borderRadius={9999}
            marginTop={4}
            backgroundColor={DOT[line.status]}
            testID={`section-${p.id}-dot-${line.area}-${line.status}`}
          />
          <Text
            width={64}
            fontFamily="$body"
            fontWeight="600"
            fontSize={12}
            lineHeight={16}
            color="$text3"
            {...fitWord(line.label)}
          >
            {line.label}
          </Text>
          <Text
            flex={1}
            fontFamily="$body"
            fontSize={12}
            lineHeight={16}
            color="$text2"
          >
            {line.text}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** The C1 skeleton: three bars at 92%, 80% and 66%. */
function Bars() {
  return (
    <>
      {["92%", "80%", "66%"].map((w) => (
        <View
          key={w}
          height={14}
          width={w}
          borderRadius={6}
          backgroundColor="$surface2"
        />
      ))}
    </>
  );
}

function Retry(p: { onPress: () => void; testID: string }) {
  const t = useT();
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      hitSlop={10}
      style={{ alignSelf: "flex-start" }}
      testID={p.testID}
    >
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={13}
        color="$accentTrainerText"
      >
        {t("tryAgain")}
      </Text>
    </Pressable>
  );
}
