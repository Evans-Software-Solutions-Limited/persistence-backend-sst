import { FlatList } from "react-native";
import { Text, View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ScreenShell } from "@/ui/components/ScreenShell";
import type { DoneRow } from "@/domain/services/athleteForms.service";
import { useT } from "@/ui/hooks/useT";
import { DoneFormRow } from "./CoachFormsSection";

export type PastCheckInsPresenterProps = {
  rows: readonly DoneRow[];
  isLoading: boolean;
  onOpen(requestId: string): void;
  onClose(): void;
};

/** Answered check-ins from before this week, newest first (PER-247). */
export function PastCheckInsPresenter(p: PastCheckInsPresenterProps) {
  const t = useT();
  const insets = useSafeAreaInsets();
  return (
    <ScreenShell
      template="pushed"
      title={t("coachTools:checkIns.past")}
      onBack={p.onClose}
      backLabel={t("train:forms.fill.backToCoach")}
      backTestID="past-check-ins-back"
    >
      <FlatList
        data={p.rows}
        keyExtractor={(row) => row.requestId}
        renderItem={({ item, index }) => (
          <DoneFormRow row={item} first={index === 0} onOpenPast={p.onOpen} />
        )}
        ListEmptyComponent={
          p.isLoading ? undefined : (
            <View paddingTop={12}>
              <Text fontFamily="$body" fontSize={14} color="$text2">
                {t("coachTools:checkIns.noneYet")}
              </Text>
            </View>
          )
        }
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 8,
          paddingBottom: insets.bottom + 24,
        }}
        testID="past-check-ins"
      />
    </ScreenShell>
  );
}
