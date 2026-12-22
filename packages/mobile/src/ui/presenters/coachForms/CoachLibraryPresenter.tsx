import type { ReactNode } from "react";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { View } from "@tamagui/core";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { HeaderIconButton, HeaderTabStrip } from "@/ui/components/foundation";
import { IconPlus, IconSearch } from "@/ui/components/icons";

/**
 * PER-129 K shell — the coach Library tab (PER-242, canvas FC3): the app
 * header ("Library"), its sections as a strip under it, C5c's library-wide
 * search (PER-198), then the open section's body.
 *
 * The header's + is New form on Forms, New workout on Workouts (PER-215),
 * New programme on Programmes and New exercise on Exercises (PER-198).
 */

export const LIBRARY_SEARCH_PLACEHOLDER = "Search programmes, workouts, forms…";

export const LIBRARY_SEGMENTS = [
  "workouts",
  "programmes",
  "exercises",
  "meals",
  "resources",
  "forms",
] as const;
export type LibrarySegment = (typeof LIBRARY_SEGMENTS)[number];

export const LIBRARY_SEGMENT_LABELS: Record<LibrarySegment, string> = {
  workouts: "Workouts",
  programmes: "Programmes",
  exercises: "Exercises",
  meals: "Meals",
  resources: "Resources",
  forms: "Forms",
};

export function isLibrarySegment(v: unknown): v is LibrarySegment {
  return (
    typeof v === "string" && (LIBRARY_SEGMENTS as readonly string[]).includes(v)
  );
}

export type CoachLibraryPresenterProps = {
  segment: LibrarySegment;
  onSegment: (segment: LibrarySegment) => void;
  onNewForm: () => void;
  onNewWorkout: () => void;
  onNewProgramme: () => void;
  onNewExercise: () => void;
  /** The library-wide search (PER-198). */
  query: string;
  onQuery: (query: string) => void;
  children: ReactNode;
};

const SECTION_TABS = LIBRARY_SEGMENTS.map((id) => ({
  id,
  label: LIBRARY_SEGMENT_LABELS[id],
  testID: `coach-library-segment-${id}`,
}));

/** The header's + for the open section; Meals and Resources have their own. */
function newAction(p: CoachLibraryPresenterProps) {
  switch (p.segment) {
    case "forms":
      return { label: "New form", onPress: p.onNewForm, id: "form" };
    case "workouts":
      return { label: "New workout", onPress: p.onNewWorkout, id: "workout" };
    case "programmes":
      return {
        label: "New programme",
        onPress: p.onNewProgramme,
        id: "programme",
      };
    case "exercises":
      return {
        label: "New exercise",
        onPress: p.onNewExercise,
        id: "exercise",
      };
    default:
      return null;
  }
}

export function CoachLibraryPresenter(p: CoachLibraryPresenterProps) {
  const action = newAction(p);
  return (
    <ScreenShell
      template="tab"
      title="Library"
      testID="coach-library"
      actions={
        action ? (
          <HeaderIconButton
            icon={IconPlus}
            label={action.label}
            onPress={action.onPress}
            testID={`coach-library-new-${action.id}`}
          />
        ) : null
      }
    >
      <HeaderTabStrip
        tabs={SECTION_TABS}
        value={p.segment}
        onChange={(id) => {
          if (isLibrarySegment(id)) p.onSegment(id);
        }}
        accent="trainer"
        accessibilityLabel="Library sections"
        testID="coach-library-segments"
      />
      <View paddingHorizontal={20}>
        <LibrarySearchField value={p.query} onChangeText={p.onQuery} />
      </View>
      <View flex={1}>{p.children}</View>
    </ScreenShell>
  );
}

/**
 * C5c's search field: 44pt, 12 radius, `#12141d` fill, hairline border,
 * a 16pt search icon and the grey placeholder.
 */
function LibrarySearchField(p: {
  value: string;
  onChangeText: (v: string) => void;
}) {
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={10}
      height={44}
      marginTop={12}
      paddingHorizontal={14}
      borderRadius={12}
      backgroundColor="$surface"
      borderWidth={1}
      borderColor="rgba(255,255,255,0.08)"
    >
      <IconSearch size={16} color="#8A8A98" />
      <TextInput
        value={p.value}
        onChangeText={p.onChangeText}
        placeholder={LIBRARY_SEARCH_PLACEHOLDER}
        placeholderTextColor="#8A8A98"
        accessibilityLabel="Search the library"
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="while-editing"
        testID="coach-library-search"
        style={{
          flex: 1,
          height: 44,
          color: "#F4F4F8",
          fontFamily: "Geist",
          fontSize: 14,
        }}
      />
    </View>
  );
}
