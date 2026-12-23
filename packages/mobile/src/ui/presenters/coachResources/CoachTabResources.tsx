import { Text, View } from "@tamagui/core";
import { FileText, Image as ImageGlyph } from "lucide-react-native";

import type { AthleteResource } from "@/domain/models/coachResources";
import { typeLabel } from "@/domain/services/coachResources.service";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { FlatRow, RowIcon, SectionHeading } from "@/ui/components/composite";
import { IconLink, IconVideo } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";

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
  const t = useT();
  return (
    <View gap={6} testID="coach-tab-resources">
      <SectionHeading
        title={t("coachTools:tabs.resources")}
        meta={p.rows?.length || null}
      />
      {p.rows === null ? (
        <View alignItems="center" paddingVertical={8}>
          <LoadingSpinner
            accessibilityLabel={t("coachTools:resources.loadingLabel")}
            testID="coach-tab-resources-loading"
          />
        </View>
      ) : p.rows.length === 0 ? (
        <Text
          fontFamily="$body"
          fontSize={13}
          lineHeight={18}
          color="$text3"
          paddingVertical={8}
          testID="coach-tab-resources-empty"
        >
          {t("coachTools:resources.nothingFrom", { name: p.firstName })}
        </Text>
      ) : (
        <View>
          {p.rows.map((r, i) => (
            <FlatRow
              key={r.assignmentId}
              first={i === 0}
              title={r.title}
              detail={`${typeLabel(r)} · ${r.openedAt ? t("coachTools:resources.openedLower") : t("coachTools:resources.newLower")}`}
              leading={<RowIcon icon={iconFor(r)} tone="neutral" />}
              onPress={() => p.onOpen(r.assignmentId)}
              accessibilityLabel={t("coachTools:programme.open", {
                name: r.title,
              })}
              testID={`coach-tab-resource-${r.assignmentId}`}
            />
          ))}
        </View>
      )}
    </View>
  );
}
