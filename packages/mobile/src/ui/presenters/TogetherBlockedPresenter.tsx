import { ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { FlatRow, TextAction } from "@/ui/components/composite";
import { TogetherAthleteAvatar } from "./TogetherAthleteAvatar";
import { useT } from "@/ui/hooks/useT";

export interface TogetherBlockedPerson {
  userId: string;
  name: string;
}

/** Together settings › Blocked: flat rows with Unblock (canvas G5). */
export function TogetherBlockedPresenter(p: {
  people: readonly TogetherBlockedPerson[] | null;
  busy?: boolean;
  notice?: string;
  onUnblock(userId: string): void;
  onBack(): void;
}) {
  const t = useT();
  const insets = useSafeAreaInsets();
  return (
    <ScreenShell
      template="pushed"
      title={t("together:blocked.title")}
      onBack={p.onBack}
      testID="together-blocked"
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: 16,
          paddingTop: 14,
          paddingBottom: insets.bottom + 30,
          gap: 8,
        }}
      >
        <Text fontFamily="$body" fontSize={12} lineHeight={17} color="$text3">
          {t("together:blocked.about")}
        </Text>
        {!!p.notice && (
          <Text
            fontFamily="$body"
            fontSize={12}
            lineHeight={17}
            color="$warningText"
            accessibilityRole="alert"
          >
            {p.notice}
          </Text>
        )}
        {p.people === null ? (
          <View flex={1} alignItems="center" justifyContent="center">
            <LoadingSpinner
              size="lg"
              accessibilityLabel={t("together:blocked.loading")}
            />
          </View>
        ) : p.people.length === 0 ? (
          <Text fontFamily="$body" fontSize={13} lineHeight={19} color="$text2">
            {t("together:blocked.none")}
          </Text>
        ) : (
          <View>
            {p.people.map((person, i) => (
              <FlatRow
                key={person.userId}
                first={i === 0}
                leading={
                  <TogetherAthleteAvatar
                    name={person.name}
                    size={36}
                    tone="neutral"
                  />
                }
                title={person.name}
                trailing={
                  <TextAction
                    disabled={p.busy}
                    accessibilityLabel={t("together:blocked.unblockName", {
                      name: person.name,
                    })}
                    onPress={() => p.onUnblock(person.userId)}
                  >
                    {t("together:blocked.unblock")}
                  </TextAction>
                }
              />
            ))}
          </View>
        )}
      </ScrollView>
    </ScreenShell>
  );
}
