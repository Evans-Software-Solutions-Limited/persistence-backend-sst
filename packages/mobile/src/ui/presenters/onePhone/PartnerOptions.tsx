import { Text, View } from "@tamagui/core";
import type {
  OnePhoneSettings,
  PreviousNumbersPermission,
} from "@/domain/ports/onePhone.port";
import type { SocialPerson } from "@/domain/ports/togetherSocial.port";
import { Ban, BellOff, UserX } from "lucide-react-native";
import { IconEye } from "@/ui/components/icons";
import { color } from "@/ui/theme/tokens";
import { TogetherAthleteAvatar } from "../TogetherAthleteAvatar";
import { TogetherSwitch } from "../TogetherSwitch";
import { FlatRow, IconTile, Notice, Small } from "./onePhoneKit";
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

const icon = { size: 18, strokeWidth: 1.75 };

/** Canvas S5: who they are, then what I can do about them. */
export function PartnerOptions(p: {
  person: SocialPerson;
  onePhone?: PartnerOnePhone;
  disabled: boolean;
  onRemove(): void;
  onBlock(): void;
}) {
  const { full, first } = personNames(p.person.displayName);
  const one = p.onePhone;
  return (
    <View gap={14} testID="partner-options">
      <View flexDirection="row" alignItems="center" gap={12}>
        <TogetherAthleteAvatar
          name={full}
          avatarUrl={p.person.avatarUrl}
          size={52}
          tone="neutral"
        />
        <View flex={1} gap={2}>
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={18}
            lineHeight={23}
            color="$text"
            accessibilityRole="header"
          >
            {full}
          </Text>
          <Small>Training partner</Small>
        </View>
      </View>
      <View>
        {one && (
          <FlatRow
            first
            leading={
              <IconTile>
                <BellOff {...icon} color={color.$text2} />
              </IconTile>
            }
            title={one.muted ? "Unmute" : `Mute workouts from ${first}`}
            subtitle={
              one.muted
                ? `Muted ${shortDate(one.muted.mutedSince)}`
                : `${first} can’t log for you on one phone. Not told.`
            }
            disabled={one.busy || p.disabled}
            onPress={() => one.onMute(!one.muted)}
          />
        )}
        {one?.numbers && (
          <FlatRow
            leading={
              <IconTile>
                <IconEye {...icon} color={color.$text2} />
              </IconTile>
            }
            title="Show my previous numbers"
            subtitle={numbersSince(one.numbers)}
            trailing={
              <TogetherSwitch
                accessibilityLabel="Show my previous numbers"
                value={one.numbers.allowed}
                disabled={one.busy || p.disabled}
                onValueChange={one.onNumbers}
              />
            }
          />
        )}
        <FlatRow
          first={!one}
          danger
          leading={
            <IconTile danger>
              <UserX {...icon} color={color.$error} />
            </IconTile>
          }
          title="Remove partner"
          subtitle="Also removes any workouts waiting between you."
          disabled={p.disabled}
          onPress={p.onRemove}
        />
        <FlatRow
          danger
          leading={
            <IconTile danger>
              <Ban {...icon} color={color.$error} />
            </IconTile>
          }
          title={`Block ${first}`}
          subtitle="Takes effect now. Waiting workouts are deleted."
          disabled={p.disabled}
          onPress={p.onBlock}
        />
      </View>
      <Notice>{one?.notice}</Notice>
    </View>
  );
}
