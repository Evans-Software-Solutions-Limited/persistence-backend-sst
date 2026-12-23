import { Text, View } from "@tamagui/core";
import { FileText, Image as ImageGlyph } from "lucide-react-native";

import type { AthleteResource } from "@/domain/models/coachResources";
import { typeLabel } from "@/domain/services/coachResources.service";
import { FlatRow, RowIcon, SectionHeading } from "@/ui/components/composite";
import { IconLink, IconVideo } from "@/ui/components/icons";

function iconFor(r: Pick<AthleteResource, "kind" | "mime">) {
  if (r.kind === "link") return IconLink;
  if (r.mime?.startsWith("image/")) return ImageGlyph;
  if (r.mime?.startsWith("video/")) return IconVideo;
  return FileText;
}

/**
 * "Resources" in Train › Plan (PER-143; PER-247, canvas T3): what this coach
 * shared, newest first, each marked new until it's opened. Tapping one opens
 * it, and the coach sees that.
 */
export function CoachTabResources(p: {
  firstName: string;
  rows: AthleteResource[] | null;
  onOpen: (assignmentId: string) => void;
}) {
  const line =
    p.rows === null
      ? "Loading resources…"
      : p.rows.length === 0
        ? `Nothing from ${p.firstName} yet. Files and links ${p.firstName} shares show here.`
        : null;
  return (
    <View gap={6} testID="coach-tab-resources">
      <SectionHeading title="Resources" meta={p.rows?.length || null} />
      {line ? (
        <Text
          fontFamily="$body"
          fontSize={13}
          lineHeight={18}
          color="$text3"
          paddingVertical={8}
          testID={`coach-tab-resources-${p.rows === null ? "loading" : "empty"}`}
        >
          {line}
        </Text>
      ) : (
        <View>
          {p.rows?.map((r, i) => (
            <FlatRow
              key={r.assignmentId}
              first={i === 0}
              title={r.title}
              detail={`${typeLabel(r)} · ${r.openedAt ? "opened" : "new"}`}
              leading={<RowIcon icon={iconFor(r)} tone="neutral" />}
              onPress={() => p.onOpen(r.assignmentId)}
              accessibilityLabel={`Open ${r.title}`}
              testID={`coach-tab-resource-${r.assignmentId}`}
            />
          ))}
        </View>
      )}
    </View>
  );
}
