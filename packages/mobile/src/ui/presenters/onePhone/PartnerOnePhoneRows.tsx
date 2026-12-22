import type {
  OnePhoneSettings,
  PreviousNumbersPermission,
} from "@/domain/ports/onePhone.port";
import { BellOff } from "lucide-react-native";
import { FlatRow, RowIcon } from "@/ui/components/composite";
import { IconEye } from "@/ui/components/icons";
import { TogetherSwitch } from "../TogetherSwitch";
import { numbersSince } from "./OnePhonePeoplePages";
import { personNames, shortDate } from "./onePhoneCopy";

/** The one-phone rows of the partner sheet; left out while they can't be read. */
export interface PartnerOnePhone {
  muted: OnePhoneSettings["muted"][number] | null;
  numbers: PreviousNumbersPermission | null;
  busy: boolean;
  notice?: string;
  onMute(muted: boolean): void;
  onNumbers(allowed: boolean): void;
}

/** Canvas S5: the two rows added at the top of a partner's sheet. */
export function PartnerOnePhoneRows(p: {
  name: string | null;
  onePhone: PartnerOnePhone;
  disabled: boolean;
}) {
  const { first } = personNames(p.name);
  const one = p.onePhone;
  const off = one.busy || p.disabled;
  return (
    <>
      <FlatRow
        first
        leading={<RowIcon icon={BellOff} tone="neutral" />}
        title={one.muted ? "Unmute" : `Mute workouts from ${first}`}
        detail={
          one.muted
            ? `Muted ${shortDate(one.muted.mutedSince)}`
            : `${first} can’t log for you on one phone. Not told.`
        }
        disabled={off}
        onPress={() => one.onMute(!one.muted)}
        trailing={null}
      />
      {one.numbers && (
        <FlatRow
          leading={<RowIcon icon={IconEye} tone="neutral" />}
          title="Show my previous numbers"
          detail={numbersSince(one.numbers)}
          trailing={
            <TogetherSwitch
              accessibilityLabel="Show my previous numbers"
              value={one.numbers.allowed}
              disabled={off}
              onValueChange={one.onNumbers}
            />
          }
        />
      )}
    </>
  );
}
