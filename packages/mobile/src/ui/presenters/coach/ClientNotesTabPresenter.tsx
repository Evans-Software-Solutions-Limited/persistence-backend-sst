import { Pressable, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import type {
  CoachNoteEntry,
  CoachNoteKind,
} from "@/domain/models/coachClientNotes";
import { dayMonth } from "@/domain/services/coachClientSections.service";
import {
  NOTE_FILTERS,
  NOTE_PILL,
  type NoteFilter,
} from "@/domain/services/coachClientNotes.service";
import { IconPlus } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { buttonHeight } from "@/shared/utils/fitWord";
import { themed, usePalette } from "@/ui/theme/ColourMode";

/**
 * PER-213: the coach's iPhone client Notes tab (C3.8b). All / Private /
 * Briefs chips with their counts, then one timeline: each entry's pill
 * (Private, Brief sent, Session), its day and its text. "Add note" and
 * "Send brief" sit at the bottom of the screen (`ClientNotesActions`).
 * A private note opens the note sheet to edit or delete. Pure.
 */

const usePills = themed(
  ({
    color,
    pick,
    wash,
  }): Record<CoachNoteKind, { bg: string; fg: string }> => ({
    private: { bg: pick(color.$surface2, color.$surface3), fg: color.$text2 },
    brief: { bg: wash("accentTrainer", 0.14), fg: color.$accentTrainerBright },
    session: { bg: wash("info", 0.12), fg: pick("#93C5FD", color.$infoText) },
  }),
);

export type ClientNotesTabProps = {
  clientFirst: string;
  /** Null while the first read is loading. */
  entries: CoachNoteEntry[] | null;
  counts: Record<NoteFilter, number>;
  filter: NoteFilter;
  onFilter: (f: NoteFilter) => void;
  /**
   * Shown above the list when only part of the timeline could be read
   * (offline, or a server without the timeline): private notes only.
   */
  partial: { onRetry: () => void } | null;
  /** The read failed with nothing to show. */
  error: { onRetry: () => void } | null;
  /** The server refused the read (coaching ended). */
  refused: boolean;
  onEditPrivate: (entry: CoachNoteEntry) => void;
};

function Muted(p: { children: string; testID: string }) {
  return (
    <Text
      fontFamily="$body"
      fontSize={13}
      lineHeight={18}
      color="$text3"
      paddingVertical={12}
      testID={p.testID}
    >
      {p.children}
    </Text>
  );
}

function RetryLine(p: { text: string; onRetry: () => void; testID: string }) {
  const t = useT();
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={8}
      paddingVertical={10}
      testID={p.testID}
    >
      <Text
        flex={1}
        fontFamily="$body"
        fontSize={12.5}
        lineHeight={17}
        color="$text3"
      >
        {p.text}
      </Text>
      <Pressable
        onPress={p.onRetry}
        accessibilityRole="button"
        hitSlop={12}
        testID={`${p.testID}-retry`}
      >
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={12.5}
          color="$accentTrainerText"
        >
          {t("retry")}
        </Text>
      </Pressable>
    </View>
  );
}

/** Canvas `.chip` / `.chip.on`, with the mono count. */
function Chips(p: {
  counts: Record<NoteFilter, number>;
  filter: NoteFilter;
  onFilter: (f: NoteFilter) => void;
}) {
  const { edge, wash } = usePalette();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8 }}
      accessibilityRole="tablist"
      testID="notes-chips"
    >
      {NOTE_FILTERS.map((f) => {
        const on = f.key === p.filter;
        return (
          <Pressable
            key={f.key}
            onPress={() => p.onFilter(f.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${f.label}, ${p.counts[f.key]}`}
            testID={`notes-chip-${f.key}`}
          >
            <View
              height={34}
              paddingHorizontal={13}
              borderRadius={9999}
              borderWidth={1}
              borderColor={on ? edge("accentTrainer", 0.5) : "$border2"}
              backgroundColor={on ? wash("accentTrainer", 0.14) : "$surface"}
              flexDirection="row"
              alignItems="center"
              gap={6}
            >
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={13}
                color={on ? "$text" : "$text2"}
              >
                {f.label}
              </Text>
              <Text
                fontFamily="$mono"
                fontWeight="600"
                fontSize={12}
                color={on ? "$accentTrainerBright" : "$text3"}
                testID={`notes-chip-${f.key}-count`}
              >
                {String(p.counts[f.key])}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function Entry(p: {
  entry: CoachNoteEntry;
  onEditPrivate: (entry: CoachNoteEntry) => void;
}) {
  const t = useT();
  const e = p.entry;
  const pill = usePills()[e.kind];
  const day = dayMonth(e.at);
  const body = (
    <View
      paddingVertical={12}
      borderBottomWidth={1}
      borderBottomColor="$border"
      gap={4}
    >
      <View flexDirection="row" alignItems="center" gap={8}>
        <View
          height={22}
          paddingHorizontal={8}
          borderRadius={9999}
          backgroundColor={pill.bg}
          justifyContent="center"
          testID={`notes-entry-${e.id}-pill-${e.kind}`}
        >
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={11}
            color={pill.fg}
          >
            {NOTE_PILL[e.kind]}
          </Text>
        </View>
        <Text fontFamily="$mono" fontSize={11} color="$text3">
          {day}
        </Text>
      </View>
      <Text fontFamily="$body" fontSize={13.5} lineHeight={19} color="$text2">
        {e.text}
      </Text>
    </View>
  );
  if (e.kind !== "private")
    return (
      <View
        accessible
        accessibilityLabel={`${NOTE_PILL[e.kind]}, ${day}. ${e.text}`}
        testID={`notes-entry-${e.id}`}
      >
        {body}
      </View>
    );
  return (
    <Pressable
      onPress={() => p.onEditPrivate(e)}
      accessibilityRole="button"
      accessibilityLabel={t("coach:notesTab.noteLabel", { day, text: e.text })}
      accessibilityHint={t("coach:notesTab.noteHint")}
      testID={`notes-entry-${e.id}`}
    >
      {body}
    </Pressable>
  );
}

const EMPTY = {
  all: "coach:notesTab.noneAll",
  private: "coach:notesTab.nonePrivate",
  brief: "coach:notesTab.noneBrief",
} as const satisfies Record<NoteFilter, string>;

export function ClientNotesTabPresenter(p: ClientNotesTabProps) {
  const t = useT();
  if (p.refused) {
    return (
      <View paddingHorizontal={20} testID="client-notes-tab">
        <Muted testID="notes-refused">
          {t("coach:notesTab.denied", { name: p.clientFirst })}
        </Muted>
      </View>
    );
  }
  const shown = p.entries;
  return (
    <View paddingHorizontal={20} paddingTop={8} testID="client-notes-tab">
      <Chips counts={p.counts} filter={p.filter} onFilter={p.onFilter} />
      {p.partial ? (
        <RetryLine
          text={t("coach:notesTab.privateOnly")}
          onRetry={p.partial.onRetry}
          testID="notes-partial"
        />
      ) : null}
      {shown === null ? (
        p.error ? (
          <RetryLine
            text={t("coach:notesTab.failed")}
            onRetry={p.error.onRetry}
            testID="notes-error"
          />
        ) : (
          <Muted testID="notes-loading">{t("loadingEllipsis")}</Muted>
        )
      ) : shown.length === 0 ? (
        <Muted testID={`notes-empty-${p.filter}`}>
          {t(EMPTY[p.filter], { name: p.clientFirst })}
        </Muted>
      ) : (
        shown.map((e) => (
          <Entry
            key={`${e.kind}-${e.id}`}
            entry={e}
            onEditPrivate={p.onEditPrivate}
          />
        ))
      )}
    </View>
  );
}

/**
 * C3.8b: "+ Add note" (outlined) and "Send brief" (violet), side by side
 * at the bottom of the screen.
 */
export function ClientNotesActions(p: {
  onAddNote: () => void;
  onSendBrief: () => void;
}) {
  const { color } = usePalette();
  const t = useT();
  return (
    <View flexDirection="row" gap={8} testID="notes-actions">
      <Pressable
        onPress={p.onAddNote}
        accessibilityRole="button"
        testID="notes-add"
        style={{ flex: 1 }}
      >
        <View
          {...buttonHeight(48)}
          borderRadius={14}
          borderWidth={1}
          borderColor="$border3"
          backgroundColor="$bg"
          flexDirection="row"
          alignItems="center"
          justifyContent="center"
          gap={8}
        >
          <IconPlus size={16} color={color.$text} />
          <Text fontFamily="$body" fontWeight="600" fontSize={14} color="$text">
            {t("coach:notesTab.add")}
          </Text>
        </View>
      </Pressable>
      <Pressable
        onPress={p.onSendBrief}
        accessibilityRole="button"
        testID="notes-send-brief"
        style={{ flex: 1 }}
      >
        <View
          {...buttonHeight(48)}
          borderRadius={14}
          backgroundColor="$accentTrainer"
          outlineStyle="solid"
          outlineWidth={1}
          outlineColor="$accentTrainerEdge"
          outlineOffset={-1}
          alignItems="center"
          justifyContent="center"
        >
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={14}
            color="$accentTrainerInk"
          >
            {t("coach:notesTab.sendBrief")}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}
