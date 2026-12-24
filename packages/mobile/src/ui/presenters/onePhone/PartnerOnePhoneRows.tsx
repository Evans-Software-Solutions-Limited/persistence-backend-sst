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
import { useT } from "@/ui/hooks/useT";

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
  const t = useT();
  const { first } = personNames(p.name);
  const one = p.onePhone;
  const off = one.busy || p.disabled;
  return (
    <>
      <FlatRow
        first
        leading={<RowIcon icon={BellOff} tone="neutral" />}
        title={
          one.muted
            ? t("together:onePhone.partner.unmute")
            : t("together:onePhone.partner.mute", { name: first })
        }
        detail={
          one.muted
            ? t("together:onePhone.muted.since", {
                date: shortDate(one.muted.mutedSince),
              })
            : t("together:onePhone.partner.muteDetail", { name: first })
        }
        disabled={off}
        onPress={() => one.onMute(!one.muted)}
        trailing={null}
      />
      {one.numbers && (
        <FlatRow
          leading={<RowIcon icon={IconEye} tone="neutral" />}
          title={t("together:onePhone.numbers.showMine")}
          detail={numbersSince(one.numbers)}
          trailing={
            <TogetherSwitch
              accessibilityLabel={t("together:onePhone.numbers.showMine")}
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
