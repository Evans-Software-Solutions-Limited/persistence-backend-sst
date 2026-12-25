import { RefreshControl, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";

import type { Workout } from "@/domain/models/workout";
import { workoutLibraryLine } from "@/domain/services/coachWorkoutLibrary.service";
import { PLogoDrawLoader } from "@/ui/components";
import { Btn } from "@/ui/components/foundation";
import { IconDumbbell } from "@/ui/components/icons";
import { ListRow, OfflineNote } from "./kit";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * PER-215 — Library → Workouts on the coach iPhone. Canvas C5c's list row
 * (violet icon, name, grey facts line, chevron, hairline), one per workout
 * the coach has built. States follow the library states board: nothing
 * cached → loader; nothing cached and the read failed → "Couldn't load";
 * none yet (an empty cache, even if the refresh failed) → "No workouts yet" with Create workout. The header's + (the
 * Library shell) also creates one.
 */
export type WorkoutsLibraryPresenterProps = {
  workouts: readonly Workout[];
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  /** A cached library exists, even an empty one (see useCoachWorkoutLibrary). */
  hasCache: boolean;
  offline: boolean;
  onRefresh: () => void;
  onOpen: (workoutId: string) => void;
  onCreate: () => void;
};

export function WorkoutsLibraryPresenter(p: WorkoutsLibraryPresenterProps) {
  const { color } = usePalette();
  const t = useT();
  const nothing = p.workouts.length === 0;
  if (p.isLoading && nothing) {
    return (
      <View
        flex={1}
        alignItems="center"
        justifyContent="center"
        testID="workouts-library-loader"
      >
        <PLogoDrawLoader />
      </View>
    );
  }
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 140 }}
      refreshControl={
        <RefreshControl refreshing={p.isRefreshing} onRefresh={p.onRefresh} />
      }
      testID="workouts-library"
    >
      {p.offline ? <OfflineNote testID="workouts-library-offline" /> : null}
      {nothing && p.error !== null && !p.hasCache ? (
        <EmptyBlock
          title={t("coachTools:workouts.couldntLoadYours")}
          body={t("coachTools:workouts.checkConnection")}
          action={t("tryAgain")}
          onAction={p.onRefresh}
          testID="workouts-library-error"
        />
      ) : nothing ? (
        <EmptyBlock
          title={t("coachTools:workouts.none")}
          body={t("coachTools:workouts.noneBody")}
          action={t("coachTools:workouts.create")}
          onAction={p.onCreate}
          testID="workouts-library-empty"
        />
      ) : (
        <View marginTop={6}>
          {p.workouts.map((w) => {
            const line = workoutLibraryLine(w);
            return (
              <ListRow
                key={w.id}
                leading={
                  <IconDumbbell size={18} color={color.$accentTrainerText} />
                }
                title={w.name}
                subtitle={line}
                onPress={() => p.onOpen(w.id)}
                accessibilityLabel={`${w.name}, ${line}`}
                testID={`workouts-row-${w.id}`}
              />
            );
          })}
        </View>
      )}
    </ScrollView>
  );
}

function EmptyBlock(p: {
  title: string;
  body: string;
  action: string;
  onAction: () => void;
  testID: string;
}) {
  return (
    <View alignItems="center" paddingTop={48} gap={6} testID={p.testID}>
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={16}
        lineHeight={22}
        color="$text"
        textAlign="center"
      >
        {p.title}
      </Text>
      <Text
        fontFamily="$body"
        fontSize={13}
        lineHeight={18}
        color="$text3"
        textAlign="center"
        maxWidth={280}
      >
        {p.body}
      </Text>
      <View marginTop={12}>
        <Btn
          variant="soft"
          tone="trainer"
          size="md"
          onPress={p.onAction}
          testID={`${p.testID}-action`}
        >
          {p.action}
        </Btn>
      </View>
    </View>
  );
}
