import { Text, View } from "@tamagui/core";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef, useState } from "react";
import {
  ScrollView,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from "react-native";
import { IconMedal } from "@/ui/components/icons";
import { useSelfMotion } from "@/ui/hooks/useSelfMotion";
import { useT } from "@/ui/hooks/useT";
import { themed, usePalette } from "@/ui/theme/ColourMode";
import type { ExerciseRecordCard } from "./exerciseRecordCards";

/** How long each card stays before the next one rolls in. */
export const RECORD_ROLL_MS = 5000;
const GAP = 10;

const useGoldWash = themed(
  ({ color, wash }) => [color.$goldDim, wash("gold", 0)] as const,
);

/** Home's gold record look (`PRCard`), with a medal to suit a shorter card. */
function GoldWash() {
  const { color } = usePalette();
  const wash = useGoldWash();
  return (
    <>
      <LinearGradient
        colors={wash}
        locations={[0, 0.8]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
      />
      <View
        position="absolute"
        top={-10}
        right={-10}
        opacity={0.18}
        pointerEvents="none"
      >
        <IconMedal size={56} color={color.$goldLine} strokeWidth={1.75} />
      </View>
    </>
  );
}

/**
 * One exercise's records, a full-width card at a time, in Home's gold medal
 * style but shorter. It rolls by itself until the user first touches it, and
 * never with Reduce Motion or a screen reader on, off screen, or with one card.
 */
export function ExerciseRecordsCarousel(p: {
  cards: readonly ExerciseRecordCard[];
  /** The page is the one on screen. */
  isFocused: boolean;
  testID?: string;
}) {
  const testID = p.testID ?? "exercise-records";
  const mayMove = useSelfMotion();
  const scroll = useRef<ScrollViewInstance | null>(null);
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const [touched, setTouched] = useState(false);
  const count = p.cards.length;
  const stride = width + GAP;
  const shown = Math.min(index, count - 1);
  const rolls = p.isFocused && mayMove && !touched && width > 0 && count > 1;

  useEffect(() => {
    if (!rolls) return;
    const timer = setTimeout(
      () =>
        scroll.current?.scrollTo({
          x: ((shown + 1) % count) * stride,
          animated: true,
        }),
      RECORD_ROLL_MS,
    );
    return () => clearTimeout(timer);
  }, [rolls, shown, count, stride]);

  const onLayout = (e: LayoutChangeEvent) =>
    setWidth(Math.round(e.nativeEvent.layout.width));
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!width) return;
    const at = Math.round(e.nativeEvent.contentOffset.x / stride);
    setIndex(Math.max(0, Math.min(count - 1, at)));
  };
  const stop = () => setTouched(true);

  return (
    <View gap={8} onLayout={onLayout} testID={testID}>
      <ScrollView
        ref={scroll}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={stride}
        decelerationRate="fast"
        disableIntervalMomentum
        scrollEventThrottle={16}
        onScroll={onScroll}
        onTouchStart={stop}
        onScrollBeginDrag={stop}
        contentContainerStyle={{ gap: GAP }}
        testID={`${testID}-scroll`}
      >
        {p.cards.map((card) => (
          <RecordCard
            key={card.key}
            card={card}
            width={width}
            testID={`${testID}-${card.key}`}
          />
        ))}
      </ScrollView>
      {count > 1 ? (
        <View
          flexDirection="row"
          justifyContent="center"
          gap={6}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          testID={`${testID}-dots`}
        >
          {p.cards.map((card, i) => (
            <View
              key={card.key}
              width={6}
              height={6}
              borderRadius={3}
              backgroundColor={i === shown ? "$text" : "$surface4"}
              testID={i === shown ? `${testID}-dot-active` : `${testID}-dot`}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function RecordCard({
  card,
  width,
  testID,
}: {
  card: ExerciseRecordCard;
  width: number;
  testID: string;
}) {
  const t = useT();
  return (
    <View
      // Until the page is measured, the card takes the width it needs.
      width={width || undefined}
      flexDirection="row"
      flexWrap="wrap"
      alignItems="center"
      columnGap={12}
      rowGap={6}
      paddingVertical={12}
      paddingHorizontal={14}
      borderRadius={16}
      borderWidth={1}
      borderColor={card.isEstimate ? "$border" : "$goldDim"}
      backgroundColor={card.isEstimate ? "$surface2" : "$cardRaised"}
      overflow="hidden"
      accessible
      accessibilityLabel={t("train:exercise.records.card", {
        label: card.label,
        value: [card.value, card.unit].filter(Boolean).join(" "),
        meaning: card.meaning,
        date: card.date,
      })}
      testID={testID}
    >
      {card.isEstimate ? null : <GoldWash />}
      {/* Large text or a long value drops the number onto its own line. */}
      <View flexGrow={1} flexShrink={1} flexBasis={170}>
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={15}
          lineHeight={20}
          color="$text"
        >
          {card.label}
        </Text>
        <Text
          fontFamily="$body"
          fontSize={12}
          lineHeight={16}
          color="$text2"
          marginTop={2}
        >
          {card.meaning}
        </Text>
        <Text
          fontFamily="$body"
          fontSize={11}
          lineHeight={15}
          color="$text3"
          marginTop={4}
        >
          {card.date}
        </Text>
      </View>
      <View flexDirection="row" alignItems="baseline" gap={4}>
        <Text
          fontFamily="$mono"
          fontWeight="600"
          fontSize={24}
          color={card.isEstimate ? "$text" : "$goldText"}
        >
          {card.isEstimate ? `≈ ${card.value}` : card.value}
        </Text>
        {card.unit ? (
          <Text fontFamily="$mono" fontSize={12} color="$text3">
            {card.unit}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
