import type { ReactNode } from "react";
import { ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";

import {
  formLine,
  programmeLine,
  type LibrarySearchResults,
} from "@/domain/services/coachLibrarySearch.service";
import { resourceMeta } from "@/domain/services/coachResources.service";
import { workoutLibraryLine } from "@/domain/services/coachWorkoutLibrary.service";
import {
  IconClipboard,
  IconDumbbell,
  IconLayers,
  IconLink,
} from "@/ui/components/icons";
import { ListRow, OfflineNote, SectionHead } from "./kit";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * PER-198 — results of the Library's library-wide search (canvas C5c's
 * "Search programmes, workouts, forms…"). One section per type that has a
 * match, each row in C5c's list-row style (violet icon, name, grey line,
 * chevron). Nothing matching says so.
 */
export type LibrarySearchPresenterProps = {
  query: string;
  results: LibrarySearchResults;
  offline: boolean;
  onOpenProgramme: (id: string) => void;
  onOpenWorkout: (id: string) => void;
  onOpenForm: (id: string) => void;
  onOpenResource: (title: string) => void;
};

export function LibrarySearchPresenter(p: LibrarySearchPresenterProps) {
  const { color } = usePalette();
  const t = useT();
  const r = p.results;
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 140 }}
      keyboardShouldPersistTaps="handled"
      testID="library-search"
    >
      {p.offline ? <OfflineNote testID="library-search-offline" /> : null}
      {r.total === 0 ? (
        <View
          alignItems="center"
          paddingTop={48}
          gap={6}
          testID="library-search-empty"
        >
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={16}
            lineHeight={22}
            color="$text"
            textAlign="center"
          >
            {t("coachTools:library.noMatches", { query: p.query.trim() })}
          </Text>
          <Text
            fontFamily="$body"
            fontSize={13}
            lineHeight={18}
            color="$text3"
            textAlign="center"
            maxWidth={280}
          >
            {t("coachTools:library.searchHint")}
          </Text>
        </View>
      ) : (
        <>
          <Section
            id="programmes"
            title={t("coachTools:library.programmes")}
            count={r.programmes.length}
            first
          >
            {r.programmes.map((x) => (
              <Row
                key={x.id}
                icon={<IconLayers size={18} color={color.$accentTrainerText} />}
                title={x.name}
                line={programmeLine(x)}
                onPress={() => p.onOpenProgramme(x.id)}
                testID={`library-search-programme-${x.id}`}
              />
            ))}
          </Section>
          <Section
            id="workouts"
            title={t("coachTools:library.workouts")}
            count={r.workouts.length}
            first={r.programmes.length === 0}
          >
            {r.workouts.map((x) => (
              <Row
                key={x.id}
                icon={
                  <IconDumbbell size={18} color={color.$accentTrainerText} />
                }
                title={x.name}
                line={workoutLibraryLine(x)}
                onPress={() => p.onOpenWorkout(x.id)}
                testID={`library-search-workout-${x.id}`}
              />
            ))}
          </Section>
          <Section
            id="forms"
            title={t("coachTools:library.forms")}
            count={r.forms.length}
            first={r.programmes.length + r.workouts.length === 0}
          >
            {r.forms.map((x) => (
              <Row
                key={x.id}
                icon={
                  <IconClipboard size={18} color={color.$accentTrainerText} />
                }
                title={x.title}
                line={formLine(x)}
                onPress={() => p.onOpenForm(x.id)}
                testID={`library-search-form-${x.id}`}
              />
            ))}
          </Section>
          <Section
            id="resources"
            title={t("coachTools:library.resources")}
            count={r.resources.length}
            first={r.total === r.resources.length}
          >
            {r.resources.map((x) => (
              <Row
                key={x.id}
                icon={<IconLink size={18} color={color.$accentTrainerText} />}
                title={x.title}
                line={resourceMeta(x)}
                onPress={() => p.onOpenResource(x.title)}
                testID={`library-search-resource-${x.id}`}
              />
            ))}
          </Section>
        </>
      )}
    </ScrollView>
  );
}

function Section(p: {
  id: "programmes" | "workouts" | "forms" | "resources";
  title: string;
  count: number;
  first?: boolean;
  children: ReactNode;
}) {
  const t = useT();
  if (p.count === 0) return null;
  return (
    <View testID={`library-search-section-${p.id}`}>
      <SectionHead
        title={t("coachTools:library.sectionCount", {
          section: p.title,
          number: p.count,
        })}
        first={p.first}
        testID={`library-search-section-${p.id}-head`}
      />
      {p.children}
    </View>
  );
}

function Row(p: {
  icon: ReactNode;
  title: string;
  line: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <ListRow
      leading={p.icon}
      title={p.title}
      subtitle={p.line}
      onPress={p.onPress}
      accessibilityLabel={`${p.title}, ${p.line}`}
      testID={p.testID}
    />
  );
}
