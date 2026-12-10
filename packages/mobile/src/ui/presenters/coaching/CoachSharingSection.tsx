import { Text, View } from "@tamagui/core";
import { Btn } from "@/ui/components/foundation";
import {
  sharingAreasNote,
  type SharingArea,
  type SharingAreas,
} from "@/domain/models/sharingAreas";
import { Eyebrow, WarnNote } from "./coachingKit";
import { SharingAreaRows } from "./SharingAreaRows";

/**
 * "<coach> can see" on the athlete's Coach tab (PER-212): the same C11j rows
 * as the invite, so the athlete can change what this coach sees at any time
 * (Brad, 5 Dec). Saved together with Save; the coach's screens show "Not
 * shared" for anything unticked.
 *
 * Pure: the container owns the form, connectivity and the save.
 */
export function CoachSharingSection(p: {
  firstName: string;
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
  return (
    <View marginTop={22} testID="coach-tab-sharing">
      <Eyebrow>{`${p.firstName} can see`}</Eyebrow>
      <View marginTop={6}>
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
            {"You're offline. Saving needs a connection."}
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
            {p.isSaving ? "Saving…" : "Save"}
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
