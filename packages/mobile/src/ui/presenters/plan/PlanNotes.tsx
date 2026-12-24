import { useState } from "react";
import { View } from "@tamagui/core";
import type { AthleteCoachingAssignment } from "@/domain/models/clientRelationship";
import { dayMonth } from "@/domain/services/coachResources.service";
import { FlatRow, RowIcon, SectionHeading } from "@/ui/components/composite";
import {
  CoachTextLine,
  openCoachTextOptions,
  useCoachText,
} from "@/ui/components/translation/CoachText";
import { IconNote } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";

type Brief = AthleteCoachingAssignment["visibleBriefs"][number];

/** How many notes show before "All" (as drawn). */
export const NOTES_SHORT = 1;

/**
 * "Notes from <coach>" in Train › Plan (PER-247, canvas T3), newest first.
 * "All" lists every note; a tap opens a note in full, in place.
 */
export function PlanNotes(p: {
  coachMention: string;
  /** The coach's name, for the options of a translated note. */
  coachName: string | null;
  notes: readonly Brief[];
}) {
  const t = useT();
  const read = useCoachText();
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const notes = [...p.notes].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  const shown = all ? notes : notes.slice(0, NOTES_SHORT);
  return (
    <View gap={6} testID="train-visible-briefs">
      <SectionHeading
        title={t("train:trainPlan.notes.title", { name: p.coachMention })}
        meta={notes.length}
        link={
          !all && notes.length > NOTES_SHORT
            ? {
                label: t("train:trainPlan.notes.all"),
                accessibilityLabel: t("train:trainPlan.notes.allLabel", {
                  number: notes.length,
                }),
                onPress: () => setAll(true),
                testID: "train-notes-all",
              }
            : null
        }
      />
      <View>
        {shown.map((note, i) => {
          const isOpen = open === note.id;
          const title = note.title?.trim();
          const date = dayMonth(note.createdAt);
          const shown = read({
            original: note.content,
            translation: note.translations?.content,
          });
          const content = shown.texts[0]!;
          const row = (
            <FlatRow
              key={note.id}
              first={i === 0}
              // An untitled note leads with its own words.
              title={title || content}
              titleLines={title || isOpen ? undefined : 2}
              detail={title ? `${content} · ${date}` : date}
              detailLines={isOpen ? undefined : 2}
              leading={<RowIcon icon={IconNote} tone="neutral" />}
              expanded={isOpen}
              onPress={() => setOpen(isOpen ? null : note.id)}
              onLongPress={
                shown.line
                  ? () => openCoachTextOptions(shown, p.coachName)
                  : undefined
              }
              testID={`train-note-${note.id}`}
            />
          );
          if (!shown.line) return row;
          return (
            <View key={note.id}>
              {row}
              {/* M8: 6pt under the text, in its column. The row's own 12pt of
                  padding moves below the line. */}
              <View marginTop={-6} paddingBottom={12} paddingLeft={48}>
                <CoachTextLine shown={shown} authorName={p.coachName} />
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}
