import { type Translate, t, translator } from "@persistence/i18n";
import type { ReactNode } from "react";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { View } from "@tamagui/core";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { HeaderIconButton, HeaderTabStrip } from "@/ui/components/foundation";
import { IconPlus, IconSearch } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * PER-129 K shell — the coach Library tab (PER-242, canvas FC3): the app
 * header ("Library"), its sections as a strip under it, C5c's library-wide
 * search (PER-198), then the open section's body.
 *
 * The header's + is New form on Forms, New workout on Workouts (PER-215),
 * New programme on Programmes and New exercise on Exercises (PER-198).
 */

/** The English of the search field's placeholder, for tests. */
export const LIBRARY_SEARCH_PLACEHOLDER = translator("en")(
  "coachTools:library.searchPlaceholder",
);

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
  get workouts() {
    return t("coachTools:library.workouts");
  },
  get programmes() {
    return t("coachTools:library.programmes");
  },
  get exercises() {
    return t("coachTools:library.exercises");
  },
  get meals() {
    return t("coachTools:library.meals");
  },
  get resources() {
    return t("coachTools:library.resources");
  },
  get forms() {
    return t("coachTools:library.forms");
  },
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

/** The header's + for the open section; Meals and Resources have their own. */
function newAction(p: CoachLibraryPresenterProps, t: Translate) {
  switch (p.segment) {
    case "forms":
      return {
        label: t("coachTools:forms.newForm"),
        onPress: p.onNewForm,
        id: "form",
      };
    case "workouts":
      return {
        label: t("coachTools:library.newWorkout"),
        onPress: p.onNewWorkout,
        id: "workout",
      };
    case "programmes":
      return {
        label: t("coachTools:library.newProgramme"),
        onPress: p.onNewProgramme,
        id: "programme",
      };
    case "exercises":
      return {
        label: t("coachTools:library.newExercise"),
        onPress: p.onNewExercise,
        id: "exercise",
      };
    default:
      return null;
  }
}

export function CoachLibraryPresenter(p: CoachLibraryPresenterProps) {
  const t = useT();
  const action = newAction(p, t);
  return (
    <ScreenShell
      template="tab"
      title={t("tabs.library")}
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
        tabs={LIBRARY_SEGMENTS.map((id) => ({
          id,
          label: LIBRARY_SEGMENT_LABELS[id],
          testID: `coach-library-segment-${id}`,
        }))}
        value={p.segment}
        onChange={(id) => {
          if (isLibrarySegment(id)) p.onSegment(id);
        }}
        accent="trainer"
        accessibilityLabel={t("coachTools:library.sections")}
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
  const { color } = usePalette();
  const t = useT();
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
      borderColor="$hairline"
    >
      <IconSearch size={16} color={color.$text3} />
      <TextInput
        value={p.value}
        onChangeText={p.onChangeText}
        placeholder={t("coachTools:library.searchPlaceholder")}
        placeholderTextColor={color.$text3}
        accessibilityLabel={t("coachTools:library.search")}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="while-editing"
        testID="coach-library-search"
        style={{
          flex: 1,
          height: 44,
          color: color.$text,
          fontFamily: "Geist",
          fontSize: 14,
        }}
      />
    </View>
  );
}
