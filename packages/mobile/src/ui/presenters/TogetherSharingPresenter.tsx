import type { ReactNode } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { BottomSheet, Card } from "@/ui/components/foundation";
import { TogetherAthleteAvatar } from "./TogetherAthleteAvatar";
import { TogetherAudienceSegment } from "./TogetherAudienceSegment";
import { TogetherBtn } from "./TogetherBtn";
import { TogetherEyebrow } from "./TogetherEyebrow";
import { TogetherSwitch } from "./TogetherSwitch";
import type { TogetherLobbyAudience } from "@/domain/ports/togetherLobby.port";
import {
  previousSummary,
  refusedCopy,
  type SharingChange,
  type SharingPerson,
  type SharingRefusal,
  type TogetherSharingState,
} from "./togetherSharing";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";

const SUB = {
  get numbers() {
    return t("together:sharing.numbersDetail");
  },
  get previous() {
    return t("together:sharing.previousDetail");
  },
  get logging() {
    return t("together:sharing.fillInDetail");
  },
};

function Row(p: {
  title: string;
  detail?: string;
  first?: boolean;
  children: ReactNode;
}) {
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={12}
      paddingVertical={12}
      borderTopWidth={p.first ? 0 : 1}
      borderColor="$border"
    >
      <View flex={1} gap={2}>
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={14}
          lineHeight={18}
          color="$text"
        >
          {p.title}
        </Text>
        {!!p.detail && (
          <Text fontFamily="$body" fontSize={12} lineHeight={17} color="$text3">
            {p.detail}
          </Text>
        )}
      </View>
      {p.children}
    </View>
  );
}

/** A previous-values recipient: avatar in their strip colour, then their name. */
function Chip(p: { person: SharingPerson; on: boolean; onPress(): void }) {
  const t = useT();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: p.on }}
      accessibilityLabel={t("together:sharing.previousWith", {
        name: p.person.name,
      })}
      hitSlop={{ top: 4, bottom: 4 }}
      onPress={p.onPress}
      testID={`together-sharing-chip-${p.person.userId}`}
    >
      <View
        height={36}
        paddingLeft={6}
        paddingRight={12}
        borderRadius={999}
        flexDirection="row"
        alignItems="center"
        gap={6}
        borderWidth={1}
        borderColor={p.on ? "$primaryLine" : "$border2"}
        backgroundColor={p.on ? "$primaryDim" : "$surface3"}
      >
        <TogetherAthleteAvatar
          name={p.person.name}
          avatarUrl={p.person.avatarUrl}
          size={24}
          tone={p.person.tone}
        />
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={12}
          color={p.on ? "$text" : "$text2"}
        >
          {p.person.name}
        </Text>
      </View>
    </Pressable>
  );
}

/**
 * The three switches, shared by the in-session sheet (with explanations and
 * recipient chips) and Together settings' live card (labels end "in this
 * session", previous values summarised).
 */
export function TogetherSharingRows(p: {
  state: TogetherSharingState;
  onChange(change: SharingChange): void;
  variant: "sheet" | "card";
}) {
  const t = useT();
  const sheet = p.variant === "sheet";
  const label = (text: string) =>
    sheet ? text : t("together:sharing.inSession", { what: text });
  // Nobody to share with yet: switches would have nothing to grant.
  if (p.state.alone)
    return (
      <View paddingVertical={12} testID="together-sharing-nobody">
        <Text fontFamily="$body" fontSize={12} lineHeight={17} color="$text3">
          {t("together:sharing.nobody")}
        </Text>
      </View>
    );
  // Everyone else has finished: what is shared can still be switched off,
  // but there is nobody left to grant anything new to.
  const locked = (on: boolean) => !on && !p.state.recipients.length;
  return (
    <>
      <Row
        title={t("together:sharing.numbers")}
        detail={sheet ? SUB.numbers : undefined}
        first
      >
        <TogetherSwitch
          accessibilityLabel={label(t("together:sharing.numbers"))}
          value={p.state.numbers}
          disabled={locked(p.state.numbers)}
          onValueChange={(value) => p.onChange({ key: "numbers", value })}
        />
      </Row>
      <Row
        title={t("together:sharing.previous")}
        detail={sheet ? SUB.previous : previousSummary(p.state)}
      >
        <TogetherSwitch
          accessibilityLabel={label(t("together:sharing.previous"))}
          value={p.state.previous}
          disabled={locked(p.state.previous)}
          onValueChange={(value) => p.onChange({ key: "previous", value })}
        />
      </Row>
      {sheet && p.state.previous && p.state.recipients.length > 0 && (
        <View flexDirection="row" flexWrap="wrap" gap={8} paddingBottom={12}>
          {p.state.recipients.map((r) => (
            <Chip
              key={r.userId}
              person={r}
              on={r.on}
              onPress={() => p.onChange({ recipient: r.userId, value: !r.on })}
            />
          ))}
        </View>
      )}
      <Row
        title={t("together:sharing.fillIn")}
        detail={sheet ? SUB.logging : undefined}
      >
        <TogetherSwitch
          accessibilityLabel={label(t("together:sharing.fillIn"))}
          value={p.state.logging}
          onValueChange={(value) => p.onChange({ key: "logging", value })}
        />
      </Row>
    </>
  );
}

/**
 * Canvas row 4, phones 1–3 (`Sharing.dc.html`): the strip's settings cog.
 * Three switches that move on tap, recipient chips under previous values, one
 * notice when the session refuses a change, and Done.
 */
/** The orange notice for a change the session refused; the switch is back. */
export function TogetherSharingRefused(p: { refusal: SharingRefusal }) {
  return (
    <View
      flexDirection="row"
      gap={10}
      alignItems="flex-start"
      paddingVertical={10}
      paddingHorizontal={12}
      borderRadius={12}
      borderWidth={1}
      borderColor="$emberLine"
      backgroundColor="$emberDim"
      accessibilityRole="alert"
      testID="together-sharing-refused"
    >
      <View
        width={6}
        height={6}
        borderRadius={999}
        backgroundColor="$emberLine"
        marginTop={6}
      />
      <Text
        flex={1}
        fontFamily="$body"
        fontSize={12}
        lineHeight={17}
        color="$text2"
      >
        {refusedCopy(p.refusal)}
      </Text>
    </View>
  );
}

export function TogetherSharingPresenter(p: {
  visible: boolean;
  state: TogetherSharingState | null;
  onChange(change: SharingChange): void;
  /** The host's "Who can join"; left out where the session can't change it. */
  audience?: {
    value: TogetherLobbyAudience | undefined;
    online: boolean;
    onChange(value: TogetherLobbyAudience): void;
  };
  /** The host can still remove someone (a safety control the canvas leaves out). */
  removable?: readonly SharingPerson[];
  onRemove?(userId: string): void;
  onDone(): void;
}) {
  const t = useT();
  return (
    <BottomSheet
      visible={p.visible}
      onClose={p.onDone}
      height="content"
      contentPadding={{ top: 4, bottom: 28 }}
      testID="together-sharing-settings"
    >
      <View gap={14}>
        <View gap={4}>
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={22}
            lineHeight={28}
            letterSpacing={-0.5}
            color="$text"
            accessibilityRole="header"
          >
            {t("together:settings.title")}
          </Text>
          <Text fontFamily="$body" fontSize={12} lineHeight={17} color="$text3">
            {t("together:sharing.thisSession")}
          </Text>
        </View>
        {p.state ? (
          <>
            <TogetherEyebrow>{t("together:sharing.what")}</TogetherEyebrow>
            <Card padX={14} padY={4}>
              <TogetherSharingRows
                state={p.state}
                onChange={p.onChange}
                variant="sheet"
              />
            </Card>
            {p.state.refused && (
              <TogetherSharingRefused refusal={p.state.refused} />
            )}
            {p.audience && (
              <>
                <TogetherEyebrow>
                  {t("together:audience.title")}
                </TogetherEyebrow>
                <TogetherAudienceSegment
                  value={p.audience.value}
                  online={p.audience.online}
                  onChange={p.audience.onChange}
                  copy={false}
                />
              </>
            )}
            {!!p.removable?.length && p.onRemove && (
              <Card padX={14} padY={4}>
                {p.removable.map((person, i) => (
                  <Row key={person.userId} title={person.name} first={i === 0}>
                    <TogetherBtn
                      variant="quiet"
                      size="md"
                      onPress={() => p.onRemove!(person.userId)}
                      accessibilityLabel={t("together:sharing.removeName", {
                        name: person.name,
                      })}
                    >
                      {t("together:remove")}
                    </TogetherBtn>
                  </Row>
                ))}
              </Card>
            )}
          </>
        ) : (
          <Text fontFamily="$body" fontSize={14} lineHeight={20} color="$text2">
            {t("together:sharing.ended")}
          </Text>
        )}
        <View marginTop={4}>
          <TogetherBtn onPress={p.onDone} testID="together-sharing-done">
            {t("done")}
          </TogetherBtn>
        </View>
      </View>
    </BottomSheet>
  );
}
