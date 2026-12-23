import { Text, View } from "@tamagui/core";
import { useState } from "react";
import { FlatRow, RowIcon, SectionHeading } from "@/ui/components/composite";
import { Btn } from "@/ui/components/foundation";
import { IconEye } from "@/ui/components/icons";
import {
  sharingAreasNote,
  sharingSummary,
  type SharingArea,
  type SharingAreas,
} from "@/domain/models/sharingAreas";
import { WarnNote } from "./coachingKit";
import { SharingAreaRows } from "./SharingAreaRows";
import { useT } from "@/ui/hooks/useT";

/**
 * "<coach> can see" in Train › Plan (PER-212; PER-247, canvas T3): one row
 * with what this coach sees now. A tap opens the invite's C11j rows in place,
 * so the athlete can change it at any time (Brad, 5 Dec). Saved together with
 * Save; the coach's screens show "Not shared" for anything unticked.
 *
 * Pure: the container owns the form, connectivity and the save.
 */
export function CoachSharingSection(p: {
  firstName: string;
  /** What's saved now, for the row; `areas` holds any unsaved change. */
  saved: SharingAreas;
  areas: SharingAreas;
  onToggle(area: SharingArea): void;
  /** "Share everything" ticked (true) or cleared (false). */
  onToggleAll(on: boolean): void;
  /** Something changed since the last save. */
  dirty: boolean;
  isSaving: boolean;
  isOffline: boolean;
  /** Inline save failure; empty hides it. */
  errorMessage: string;
  onSave(): void;
}) {
  const t = useT();
  const [opened, setOpened] = useState(false);
  // An unsaved change stays in sight, with its Save.
  const open = opened || p.dirty;
  return (
    <View gap={6} testID="coach-tab-sharing">
      <SectionHeading title={t("coach:share.canSee", { name: p.firstName })} />
      <FlatRow
        first
        title={sharingSummary(p.saved)}
        detail={t("coach:share.change")}
        leading={<RowIcon icon={IconEye} tone="neutral" />}
        expanded={open}
        onPress={() => setOpened(!open)}
        testID="coach-tab-sharing-open"
      />
      {open ? <Choices {...p} /> : null}
    </View>
  );
}

function Choices(p: Parameters<typeof CoachSharingSection>[0]) {
  const t = useT();
  return (
    <View>
      <View>
        <SharingAreaRows
          areas={p.areas}
          onToggle={p.onToggle}
          onToggleAll={p.onToggleAll}
          disabled={p.isSaving}
          testIDPrefix="coach-tab-sharing"
          coachFirstName={p.firstName}
        />
      </View>
      {p.isOffline ? (
        <View marginTop={10}>
          <WarnNote testID="coach-tab-sharing-offline">
            {t("coach:share.saveOffline")}
          </WarnNote>
        </View>
      ) : p.errorMessage !== "" ? (
        <View marginTop={10}>
          <WarnNote testID="coach-tab-sharing-error">{p.errorMessage}</WarnNote>
        </View>
      ) : null}
      {p.dirty ? (
        <View marginTop={12}>
          <Btn
            variant="filled"
            tone="primary"
            full
            disabled={p.isSaving || p.isOffline}
            onPress={p.onSave}
            testID="coach-tab-sharing-save"
          >
            {p.isSaving
              ? t("coach:quickEdit.saving")
              : t("coach:schedule.save")}
          </Btn>
        </View>
      ) : (
        <Text
          marginTop={8}
          fontFamily="$body"
          fontSize={12.5}
          lineHeight={18}
          color="$text3"
          testID="coach-tab-sharing-note"
        >
          {sharingAreasNote(p.firstName)}
        </Text>
      )}
    </View>
  );
}
