import { ScreenShell } from "@/ui/components/ScreenShell";
import { Pressable, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Card } from "@/ui/components/foundation";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { TogetherBtn } from "./TogetherBtn";
import { TogetherEyebrow } from "./TogetherEyebrow";
import { useT } from "@/ui/hooks/useT";

export interface TogetherWorkoutOption {
  id: string;
  name: string;
  /** "3 exercises · about 50 min" */
  meta: string;
}

function Radio({ on }: { on: boolean }) {
  return (
    <View
      width={18}
      height={18}
      borderRadius={9}
      borderWidth={1.5}
      borderColor={on ? "$primaryLine" : "$controlLine"}
      alignItems="center"
      justifyContent="center"
    >
      {on && (
        <View
          width={8}
          height={8}
          borderRadius={4}
          backgroundColor="$primaryLine"
        />
      )}
    </View>
  );
}

/** Canvas row 1c "Pick a workout": today's programme first, then your workouts. */
export function TogetherPickWorkoutPresenter(p: {
  today: readonly TogetherWorkoutOption[];
  others: readonly TogetherWorkoutOption[];
  selectedId: string | null;
  loading?: boolean;
  onSelect(id: string): void;
  onCreate(): void;
  onBack(): void;
}) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const list = (items: readonly TogetherWorkoutOption[]) => (
    <Card surface={0} padX={16} padY={4}>
      {items.map((w, i) => (
        <Pressable
          key={w.id}
          accessibilityRole="radio"
          accessibilityLabel={t("together:pick.choose", { name: w.name })}
          accessibilityState={{ checked: p.selectedId === w.id }}
          onPress={() => p.onSelect(w.id)}
        >
          <View
            flexDirection="row"
            alignItems="center"
            gap={12}
            paddingVertical={12}
            minHeight={60}
            borderTopWidth={i ? 1 : 0}
            borderColor="$border"
          >
            <View flex={1} gap={2}>
              <Text
                fontFamily="$display"
                fontWeight="600"
                fontSize={14}
                color="$text"
              >
                {w.name}
              </Text>
              <Text
                fontFamily="$body"
                fontSize={12}
                lineHeight={17}
                color="$text3"
              >
                {w.meta}
              </Text>
            </View>
            <Radio on={p.selectedId === w.id} />
          </View>
        </Pressable>
      ))}
    </Card>
  );
  const empty = !p.today.length && !p.others.length;
  return (
    <ScreenShell
      template="pushed"
      title={t("together:pick.title")}
      onBack={p.onBack}
      testID="together-pick-workout"
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 16,
          paddingBottom: insets.bottom + 30,
          gap: 14,
        }}
      >
        <View gap={6}>
          <Text fontFamily="$body" fontSize={13} lineHeight={19} color="$text2">
            {t("together:pick.about")}
          </Text>
        </View>
        {p.today.length > 0 && (
          <>
            <TogetherEyebrow>{t("together:pick.today")}</TogetherEyebrow>
            {list(p.today)}
          </>
        )}
        {p.others.length > 0 && (
          <>
            <TogetherEyebrow>{t("together:pick.yours")}</TogetherEyebrow>
            {list(p.others)}
          </>
        )}
        {empty && (
          <Card surface={0}>
            {p.loading ? (
              <View alignItems="center" paddingVertical={12}>
                <LoadingSpinner
                  size="lg"
                  accessibilityLabel={t("together:pick.loading")}
                />
              </View>
            ) : (
              <View gap={10}>
                <Text fontFamily="$body" fontSize={13} color="$text2">
                  {t("together:pick.none")}
                </Text>
                <TogetherBtn onPress={p.onCreate}>
                  {t("together:pick.create")}
                </TogetherBtn>
              </View>
            )}
          </Card>
        )}
      </ScrollView>
    </ScreenShell>
  );
}
