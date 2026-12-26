import { ScreenShell } from "@/ui/components/ScreenShell";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";

import { Btn } from "@/ui/components/foundation/Btn";
import { IconClipboard, IconLock, IconTimer } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * PER-130 — canvas C10q: every "when they join" form from one coach, in the
 * coach's order. "Later" leaves them waiting on the Coach tab; "Start the
 * first one" opens the first, and each one sent leads to the next.
 */

export type JoiningFormRow = {
  requestId: string;
  title: string;
  /** "14 questions · about 8 min". */
  detail: string;
};

export type JoiningFormsPresenterProps = {
  coachFirstName: string;
  headline: string;
  summary: { forms: number; questions: number; minutes: number };
  rows: readonly JoiningFormRow[];
  /** Brad's health-screening wording, once written (null until then). */
  healthCopy: string | null;
  onLater(): void;
  onStart(): void;
};

function Stat(p: {
  value: string;
  unit?: string;
  label: string;
  first: boolean;
}) {
  return (
    <View
      flex={1}
      minWidth={0}
      gap={3}
      paddingLeft={p.first ? 0 : 14}
      borderLeftWidth={p.first ? 0 : 1}
      borderLeftColor="$hairline"
    >
      <Text
        fontFamily="$mono"
        fontWeight="700"
        fontSize={20}
        lineHeight={24}
        letterSpacing={-0.5}
        color="$text"
      >
        {p.value}
        {p.unit ? (
          <Text
            fontFamily="$mono"
            fontWeight="500"
            fontSize={12}
            color="$text3"
          >
            {p.unit}
          </Text>
        ) : null}
      </Text>
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={10}
        lineHeight={12}
        letterSpacing={1.6}
        textTransform="uppercase"
        color="$text3"
      >
        {p.label}
      </Text>
    </View>
  );
}

export function JoiningFormsPresenter(p: JoiningFormsPresenterProps) {
  const t = useT();
  const { color } = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <ScreenShell
      template="pushed"
      title={t("train:forms.join.title")}
      onBack={p.onLater}
      backLabel={t("train:forms.join.later")}
      backTestID="joining-later"
    >
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 160,
        }}
        testID="joining-forms"
      >
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={12.5}
          color="$accentTrainerText"
        >
          {t("train:forms.join.from", { name: p.coachFirstName })}
        </Text>
        <Text
          fontFamily="$display"
          fontWeight="800"
          fontSize={30}
          lineHeight={36}
          letterSpacing={-0.8}
          color="$text"
          marginTop={8}
          marginBottom={6}
          accessibilityRole="header"
        >
          {p.headline}
        </Text>
        <Text fontFamily="$body" fontSize={14} lineHeight={20} color="$text2">
          {t("train:forms.join.intro", { name: p.coachFirstName })}
        </Text>
        <View
          flexDirection="row"
          marginTop={18}
          paddingVertical={12}
          borderTopWidth={1}
          borderBottomWidth={1}
          borderColor="$border2"
          testID="joining-strip"
        >
          <Stat
            first
            value={String(p.summary.forms)}
            label={t("train:forms.join.forms")}
          />
          <Stat
            first={false}
            value={String(p.summary.questions)}
            label={t("train:forms.join.questions")}
          />
          <Stat
            first={false}
            value={String(p.summary.minutes)}
            unit={t("train:forms.join.min")}
            label={t("train:forms.join.about")}
          />
        </View>
        {p.rows.map((row) => (
          <View
            key={row.requestId}
            flexDirection="row"
            alignItems="center"
            gap={12}
            paddingVertical={12}
            borderBottomWidth={1}
            borderBottomColor="$border"
            testID={`joining-row-${row.requestId}`}
          >
            <IconClipboard size={20} color={color.$accentTrainerText} />
            <View flex={1} minWidth={0} gap={2}>
              <Text
                fontFamily="$body"
                fontWeight="500"
                fontSize={15}
                lineHeight={20}
                color="$text"
              >
                {row.title}
              </Text>
              <Text
                fontFamily="$body"
                fontSize={12}
                lineHeight={16}
                color="$text3"
              >
                {row.detail}
              </Text>
            </View>
            <View
              height={22}
              paddingHorizontal={8}
              borderRadius={9999}
              backgroundColor="$border"
              flexDirection="row"
              alignItems="center"
              gap={4}
            >
              <IconTimer size={12} color={color.$text2} />
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={11}
                color="$text2"
              >
                {t("train:forms.join.toDo")}
              </Text>
            </View>
          </View>
        ))}
        <View flexDirection="row" gap={10} marginTop={14}>
          <IconLock size={16} color={color.$text2} />
          <Text
            flex={1}
            fontFamily="$body"
            fontSize={12.5}
            lineHeight={18}
            color="$text2"
          >
            {p.healthCopy
              ? `${t("train:forms.join.onlySees", { name: p.coachFirstName })} ${p.healthCopy}`
              : t("train:forms.join.onlySees", { name: p.coachFirstName })}
          </Text>
        </View>
      </ScrollView>
      <View
        position="absolute"
        left={20}
        right={20}
        bottom={Math.max(insets.bottom, 12) + 22}
        gap={6}
      >
        <Btn
          variant="filled"
          tone="trainer"
          size="lg"
          full
          onPress={p.onStart}
          testID="joining-start"
        >
          {t("train:forms.join.start")}
        </Btn>
        <Text
          textAlign="center"
          fontFamily="$body"
          fontSize={12}
          color="$text3"
        >
          {t("train:forms.join.saved")}
        </Text>
      </View>
    </ScreenShell>
  );
}
