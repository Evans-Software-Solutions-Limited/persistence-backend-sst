import { useMemo } from "react";
import { Pressable, RefreshControl, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { Card } from "@/ui/components/foundation";
import { Pill } from "@/ui/components/foundation/Pill";
import { Segmented } from "@/ui/components/foundation/Segmented";
import { toneTokens, type Tone } from "@/ui/components/foundation/tones";
import { SearchBar } from "@/ui/components/composite/SearchBar";
import { IconLayers, IconPlus, iconDefaults } from "@/ui/components/icons";
import { ErrorState, PLogoDrawLoader } from "@/ui/components";
import type { ApiError } from "@/shared/errors";
import type { ProgramSummary } from "@/domain/models/program";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <ProgramsListPresenter> — the coach Programmes BODY (specs/24-coach-authoring
 * § B.2). Ports the prototype's `ProgramsScreenV2` (design-source/screens/
 * coach.jsx:286-388) body content: SearchBar → trainer-accent Segmented
 * (Active | Drafts) → the accent-cycling `ProgramRowV2` cards → dashed
 * "+ New programme" CTA.
 *
 * BODY-ONLY: the outer screen chrome (top safe-area inset, large HeaderBar
 * with the `N ACTIVE · N DRAFTS` eyebrow + trailing "+") is now owned by
 * the coach Library tab (`<CoachLibraryPresenter>`, PER-198; the old
 * Programs-tab hub is gone) — this presenter no
 * longer renders it. The `N ACTIVE · N DRAFTS` count line is dropped with the
 * HeaderBar (low value; the Active/Drafts segmented already labels the
 * split) — see design.md § B.2 for the call.
 *
 * The prototype's tag-filter chip row and "Archive" segment are DROPPED: the
 * backend models neither tags nor an archive state (specs/19-programs D6 —
 * ACTIVE/DRAFT is the only status axis, derived from `activeClientCount > 0`).
 *
 * Pure presentational; cache-first (renders whatever list is present, blocking
 * loader/error only when there's nothing at all). Search + segment are
 * controlled by the container.
 */

export type ProgramSegment = "Active" | "Drafts";

/** Left-accent cycle — client-derived, no backend colour column (D6 / brief). */
const ACCENT_CYCLE: Tone[] = ["primary", "gold", "success", "ember"];

export type ProgramsListPresenterProps = {
  programs: ProgramSummary[];
  searchQuery: string;
  onSearchChange: (next: string) => void;
  segment: ProgramSegment;
  onSegmentChange: (next: ProgramSegment) => void;
  isLoading: boolean;
  isRefreshing: boolean;
  error?: ApiError | null;
  onRefresh: () => void;
  onCreate: () => void;
  onOpenProgram: (id: string) => void;
  testID?: string;
};

/** ACTIVE = at least one live assignment; DRAFT otherwise (derived — D6). */
export function isProgramActive(p: ProgramSummary): boolean {
  return p.activeClientCount > 0;
}

/** Filter by segment status then case-insensitive name match. */
export function filterPrograms(
  programs: ProgramSummary[],
  segment: ProgramSegment,
  query: string,
): ProgramSummary[] {
  const q = query.trim().toLowerCase();
  return programs.filter((p) => {
    const active = isProgramActive(p);
    if (segment === "Active" && !active) return false;
    if (segment === "Drafts" && active) return false;
    if (q && !p.name.toLowerCase().includes(q)) return false;
    return true;
  });
}

function ProgramRowV2({
  program,
  accent,
  onPress,
  testID,
}: {
  program: ProgramSummary;
  accent: Tone;
  onPress: () => void;
  testID?: string;
}) {
  const t = useT();
  const active = isProgramActive(program);
  const subtle =
    program.description && program.description.trim().length > 0
      ? program.description
      : t("coachTools:programmes.daysAWeek", { count: program.daysPerWeek });

  return (
    <Card
      pad={14}
      radius={14}
      onPress={onPress}
      testID={testID}
      accessibilityLabel={t("coachTools:programmes.label", {
        name: program.name,
      })}
      style={{ borderLeftWidth: 3, borderLeftColor: toneTokens(accent).line }}
    >
      <View
        flexDirection="row"
        alignItems="flex-start"
        justifyContent="space-between"
        marginBottom={10}
      >
        <View flex={1} paddingRight={12}>
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={16}
            color="$text"
            numberOfLines={1}
          >
            {program.name}
          </Text>
          <Text
            fontFamily="$body"
            fontSize={12}
            color="$text3"
            marginTop={2}
            numberOfLines={1}
          >
            {subtle}
          </Text>
        </View>
        <Pill tone={active ? "success" : "neutral"} size="xs">
          {active
            ? t("coachTools:programmes.activePill")
            : t("coachTools:programmes.draftPill")}
        </Pill>
      </View>
      <View flexDirection="row" alignItems="center" gap={6} flexWrap="wrap">
        <Pill tone="neutral" size="xs">
          {program.durationWeeks !== null
            ? t("coachTools:programmes.weeksPill", {
                count: program.durationWeeks,
              })
            : t("coachTools:programmes.ongoingPill")}
        </Pill>
        {program.activeClientCount > 0 ? (
          <Pill tone="trainer" size="xs">
            {t("coachTools:programmes.clientsPill", {
              count: program.activeClientCount,
            })}
          </Pill>
        ) : null}
      </View>
    </Card>
  );
}

function EmptyState({
  title,
  body,
  testID,
}: {
  title: string;
  body: string;
  testID: string;
}) {
  const { color } = usePalette();
  return (
    <Card pad={24} radius={14} testID={testID} style={{ alignItems: "center" }}>
      <View
        width={56}
        height={56}
        borderRadius={9999}
        backgroundColor="$accentTrainerDim"
        alignItems="center"
        justifyContent="center"
        marginBottom={12}
      >
        <IconLayers
          {...iconDefaults({ size: 24 })}
          color={color.$accentTrainerText}
        />
      </View>
      <Text
        fontFamily="$display"
        fontWeight="700"
        fontSize={16}
        color="$text"
        marginBottom={4}
        textAlign="center"
      >
        {title}
      </Text>
      <Text
        fontFamily="$body"
        fontSize={13}
        color="$text3"
        textAlign="center"
        lineHeight={18}
      >
        {body}
      </Text>
    </Card>
  );
}

export function ProgramsListPresenter(props: ProgramsListPresenterProps) {
  const { color } = usePalette();
  const t = useT();
  const {
    programs,
    searchQuery,
    onSearchChange,
    segment,
    onSegmentChange,
    isLoading,
    isRefreshing,
    error,
    onRefresh,
    onCreate,
    onOpenProgram,
    testID,
  } = props;

  const filtered = useMemo(
    () => filterPrograms(programs, segment, searchQuery),
    [programs, segment, searchQuery],
  );

  if (isLoading && programs.length === 0) {
    return (
      <View
        flex={1}
        alignItems="center"
        justifyContent="center"
        testID="programs-loader"
      >
        <PLogoDrawLoader />
      </View>
    );
  }
  if (error && programs.length === 0) {
    return (
      <View flex={1} testID="programs-error-state">
        <ErrorState
          message={t("coachTools:programmes.couldntLoad")}
          onRetry={onRefresh}
        />
      </View>
    );
  }

  const hasAny = programs.length > 0;

  return (
    <View flex={1} testID={testID}>
      <ScrollView
        testID="programs-scroll"
        contentContainerStyle={{ paddingBottom: 140 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} />
        }
      >
        <View paddingHorizontal={16} gap={12}>
          <SearchBar
            placeholder={t("coachTools:programmes.search")}
            value={searchQuery}
            onChangeText={onSearchChange}
            testID="programs-search"
          />

          <Segmented
            options={[
              { value: "Active", label: t("coachTools:programmes.active") },
              { value: "Drafts", label: t("coachTools:programmes.drafts") },
            ]}
            value={segment}
            onChange={(v) => onSegmentChange(v as ProgramSegment)}
            accent="trainer"
            testID="programs-segmented"
          />

          {!hasAny ? (
            <EmptyState
              title={t("coachTools:programmes.none")}
              body={t("coachTools:programmes.noneBody")}
              testID="programs-empty"
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              title={t("coachTools:programmes.nothing")}
              body={t("coachTools:programmes.nothingBody")}
              testID="programs-empty-filtered"
            />
          ) : (
            <View gap={10}>
              {filtered.map((program, i) => (
                <ProgramRowV2
                  key={program.id}
                  program={program}
                  accent={ACCENT_CYCLE[i % ACCENT_CYCLE.length]}
                  onPress={() => onOpenProgram(program.id)}
                  testID={`program-row-${program.id}`}
                />
              ))}
            </View>
          )}

          {/* Dashed "+ New programme" CTA (prototype). */}
          <Pressable
            onPress={onCreate}
            accessibilityRole="button"
            accessibilityLabel={t("coachTools:library.newProgramme")}
            testID="programs-new-cta"
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
          >
            <View
              paddingVertical={14}
              borderRadius={14}
              borderWidth={1.5}
              borderColor="$border2"
              alignItems="center"
              justifyContent="center"
              flexDirection="row"
              gap={8}
              style={{ borderStyle: "dashed" }}
            >
              <IconPlus
                size={14}
                strokeWidth={2.5}
                color={color.$accentTrainerText}
              />
              <Text
                fontFamily="$display"
                fontWeight="600"
                fontSize={13}
                color="$accentTrainerText"
              >
                {t("coachTools:library.newProgramme")}
              </Text>
            </View>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}
