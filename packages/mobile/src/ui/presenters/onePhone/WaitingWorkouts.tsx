import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import type { WaitingWorkout } from "@/domain/ports/onePhone.port";
import {
  TogetherAthleteAvatar,
  type TogetherAvatarTone,
} from "../TogetherAthleteAvatar";
import { FlatRow, Small, TimeChip } from "./onePhoneKit";
import { dayAndTime, personNames, timeLeft } from "./onePhoneCopy";

/** Rings in list order (canvas P5). */
const TONES: readonly TogetherAvatarTone[] = ["primary", "success", "gold"];
const face = (item: WaitingWorkout, index: number) => (
  <TogetherAthleteAvatar
    name={personNames(item.sender.displayName).full}
    avatarUrl={item.sender.avatarUrl}
    size={36}
    tone={TONES[index % TONES.length]}
  />
);
interface Props {
  waiting: readonly WaitingWorkout[];
  now: number;
  onOpen(id: string): void;
}

/** Canvas P4 and P5: the top of the Together page. */
export function HubWaitingWorkouts(p: Props) {
  return (
    <View testID="one-phone-waiting">
      <Text
        fontFamily="$display"
        fontSize={10.5}
        lineHeight={14}
        fontWeight="600"
        letterSpacing={1.7}
        textTransform="uppercase"
        color="$primary"
        accessibilityRole="header"
      >
        {`Waiting for you · ${p.waiting.length}`}
      </Text>
      {p.waiting.map((item, i) => (
        <FlatRow
          key={item.id}
          first={i === 0}
          leading={face(item, i)}
          title={item.workoutName}
          subtitle={`${personNames(item.sender.displayName).first} · ${dayAndTime(item.startedAt)}`}
          trailing={<TimeChip expiresAt={item.expiresAt} now={p.now} />}
          accessibilityLabel={`${item.workoutName}, ${personNames(item.sender.displayName).first}, ${timeLeft(item.expiresAt, p.now)}`}
          onPress={() => p.onOpen(item.id)}
        />
      ))}
    </View>
  );
}
/** Canvas P3: where those workouts would show. */
export function HubNoneWaiting() {
  return (
    <Small>
      Workouts a partner logs for you on their phone show at the top of this
      page.
    </Small>
  );
}

const HOME_ROWS = 2;
/** Canvas `.pill.soft`: drawn 32pt high, touched at 44pt. */
function ReviewPill(p: { label: string; onPress(): void }) {
  return (
    <Pressable
      onPress={p.onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={p.label}
      style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
    >
      <View
        height={32}
        paddingHorizontal={14}
        borderRadius={10}
        backgroundColor="$primaryDim"
        justifyContent="center"
      >
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={13}
          color="$primary"
        >
          Review
        </Text>
      </View>
    </Pressable>
  );
}

/** Canvas HW1 and HW2: under Home's rings, two at most. */
export function HomeWaitingWorkouts(p: Props & { onTogether(): void }) {
  return (
    <View gap={6} testID="home-one-phone-waiting">
      <View flexDirection="row" alignItems="baseline" gap={6}>
        <Text
          fontFamily="$display"
          fontWeight="700"
          fontSize={18}
          lineHeight={23}
          letterSpacing={-0.3}
          color="$text"
          accessibilityRole="header"
        >
          Waiting for you
        </Text>
        <Text flex={1} fontFamily="$mono" fontSize={12} color="$text3">
          {`${p.waiting.length} to save`}
        </Text>
        <Text
          fontFamily="$body"
          fontSize={12}
          color="$primary"
          accessibilityRole="button"
          onPress={p.onTogether}
        >
          Together ›
        </Text>
      </View>
      <View>
        {p.waiting.slice(0, HOME_ROWS).map((item, i) => (
          <FlatRow
            key={item.id}
            first={i === 0}
            leading={face(item, i)}
            title={item.workoutName}
            subtitle={`${personNames(item.sender.displayName).first} logged it with you · ${timeLeft(item.expiresAt, p.now)}`}
            trailing={
              <ReviewPill
                label={`Review ${item.workoutName}`}
                onPress={() => p.onOpen(item.id)}
              />
            }
          />
        ))}
      </View>
    </View>
  );
}
