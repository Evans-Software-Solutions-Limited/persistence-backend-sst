import type { ReactNode } from "react";
import { Pressable, ScrollView } from "react-native";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { useSheetDismiss } from "@/ui/hooks/useSheetDismiss";
import { Text, View } from "@tamagui/core";
import { BottomSheet } from "@/ui/components/foundation";
import {
  IconCheck,
  IconChevronR,
  IconPlus,
  IconQr,
  IconSearch,
  IconSend,
  IconShareUp,
  IconUsers,
  IconWifiOff,
  IconX,
  iconDefaults,
} from "@/ui/components/icons";
import { ScreenShell } from "@/ui/components/ScreenShell";
import {
  MAX_ONE_PHONE_PARTNERS,
  type OnePhoneContact,
  type OnePhonePerson,
} from "@/domain/services/onePhoneSession";
import { tint } from "@/ui/theme/tint";
import { color } from "@/ui/theme/tokens";
import {
  TOGETHER_PARTNER_TONES,
  TogetherAthleteAvatar,
} from "../TogetherAthleteAvatar";
import { TogetherBtn } from "../TogetherBtn";
import { TogetherEyebrow } from "../TogetherEyebrow";
import { TogetherPill } from "../TogetherPill";
import { TogetherToast } from "../TogetherToast";
import {
  FlatRow,
  Footer,
  GhostBtn,
  Notice,
  SheetHeading,
  Small,
} from "./onePhoneKit";
import { andNames, personNames } from "./onePhoneCopy";

/** Canvas `.cb`: 24pt r8. */
function Tick({ on }: { on: boolean }) {
  return (
    <View
      width={24}
      height={24}
      borderRadius={8}
      borderWidth={1.5}
      borderColor={on ? "$primary" : "$text4"}
      backgroundColor={on ? "$primary" : "transparent"}
      alignItems="center"
      justifyContent="center"
    >
      {on && <IconCheck size={14} color={color.$bg} strokeWidth={2.5} />}
    </View>
  );
}
function CyanTile({ children }: { children: ReactNode }) {
  return (
    <View
      width={36}
      height={36}
      borderRadius={10}
      flexShrink={0}
      alignItems="center"
      justifyContent="center"
      style={{ backgroundColor: tint(color.$primary, 0.1) }}
    >
      {children}
    </View>
  );
}
const chevron = (
  <IconChevronR size={16} color={color.$text4} strokeWidth={1.75} />
);
const cyan = { color: color.$primary, size: 18, strokeWidth: 1.75 } as const;

/** Canvas A2, A4–A7: who's training with you. The add sheet (A3) sits on top. */
export function PickPartnersPresenter(p: {
  /** Everyone who can be logged for, after the search. */
  contacts: readonly OnePhoneContact[];
  /** Invited from here and not answered yet. */
  invited: readonly OnePhonePerson[];
  /** In the order they were ticked, which sets their colours. */
  selected: readonly OnePhoneContact[];
  /** This account has no training partners at all (A6). */
  empty: boolean;
  loading?: boolean;
  offline?: boolean;
  query: string;
  onQuery(value: string): void;
  onToggle(contact: OnePhoneContact): void;
  onAdd(): void;
  onStart(): void;
  onAlone(): void;
  onBack(): void;
  busy?: boolean;
  /** Changing who's in a one-phone workout that's already running. */
  running?: boolean;
  notice?: string;
  toast: { kind: "sent" | "accepted"; message: string } | null;
}) {
  const full = p.selected.length >= MAX_ONE_PHONE_PARTNERS;
  const names = p.selected.map((c) => personNames(c.displayName).first);
  const seat = (userId: string) =>
    p.selected.findIndex((c) => c.userId === userId);
  return (
    <ScreenShell
      template="pushed"
      onBack={p.onBack}
      backLabel="Back to Train together"
      testID="one-phone-partners"
      action={
        <Text
          fontFamily="$mono"
          fontSize={13}
          lineHeight={18}
          color="$text3"
          paddingRight={12}
        >
          {`${p.selected.length} of ${MAX_ONE_PHONE_PARTNERS}`}
        </Text>
      }
    >
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 20,
          gap: 12,
        }}
      >
        <View gap={4}>
          <TogetherEyebrow>One phone</TogetherEyebrow>
          <Text
            fontFamily="$display"
            fontWeight="800"
            fontSize={30}
            lineHeight={36}
            letterSpacing={-1}
            color="$text"
            accessibilityRole="header"
          >
            Who’s training with you?
          </Text>
        </View>
        {p.empty ? (
          <View
            flex={1}
            alignItems="center"
            justifyContent="center"
            gap={12}
            paddingHorizontal={12}
          >
            <View
              width={64}
              height={64}
              borderRadius={999}
              borderWidth={1}
              borderColor="$border2"
              backgroundColor="$surface"
              alignItems="center"
              justifyContent="center"
            >
              <IconUsers size={26} color={color.$text3} strokeWidth={1.75} />
            </View>
            <Text
              fontFamily="$display"
              fontWeight="600"
              fontSize={17}
              lineHeight={22}
              color="$text"
              textAlign="center"
            >
              No training partners yet
            </Text>
            <Text
              fontFamily="$body"
              fontSize={14}
              lineHeight={21}
              color="$text2"
              textAlign="center"
            >
              You can log for people who are your training partners. Add one
              with your QR or theirs, then come back.
            </Text>
            <Notice>{p.notice}</Notice>
          </View>
        ) : (
          <>
            {p.offline && (
              <View
                flexDirection="row"
                gap={10}
                padding={12}
                borderRadius={12}
                borderWidth={1}
                borderColor="$border"
                backgroundColor="$surface"
                accessibilityRole="alert"
                testID="one-phone-offline"
              >
                <IconWifiOff
                  size={16}
                  color={color.$ember}
                  strokeWidth={1.75}
                />
                <Text
                  flex={1}
                  fontFamily="$body"
                  fontSize={12.5}
                  lineHeight={18}
                  color="$text2"
                >
                  You’re offline. These are the partners saved on this phone.
                  Their workouts send when you’re back online.
                </Text>
              </View>
            )}
            <View
              height={44}
              borderRadius={12}
              borderWidth={1}
              borderColor="$border"
              backgroundColor="$surface2"
              flexDirection="row"
              alignItems="center"
              gap={10}
              paddingHorizontal={14}
            >
              <IconSearch size={16} color={color.$text3} strokeWidth={1.75} />
              <TextInput
                value={p.query}
                onChangeText={p.onQuery}
                placeholder="Search partners"
                placeholderTextColor={color.$text3}
                accessibilityLabel="Search partners"
                autoCorrect={false}
                testID="one-phone-search"
                style={{
                  flex: 1,
                  height: 44,
                  color: color.$text,
                  fontSize: 14,
                }}
              />
            </View>
            <Notice>{p.notice}</Notice>
            <View>
              <FlatRow
                first
                leading={
                  <CyanTile>
                    <IconPlus {...cyan} />
                  </CyanTile>
                }
                title="Add a training partner"
                subtitle="Show your QR or scan theirs"
                trailing={chevron}
                onPress={p.onAdd}
                testID="one-phone-add"
              />
              {p.invited.map((person) => {
                const { full: name, first } = personNames(person.displayName);
                return (
                  <FlatRow
                    key={`invited-${person.userId}`}
                    leading={
                      <TogetherAthleteAvatar
                        name={name}
                        avatarUrl={person.avatarUrl}
                        size={36}
                        tone="info"
                      />
                    }
                    title={name}
                    subtitle={`Waiting for ${first} to accept on their phone`}
                    trailing={<StatusChip tone="cyan">Invited</StatusChip>}
                    testID={`one-phone-invited-${person.userId}`}
                  />
                );
              })}
              {p.contacts.map((contact) => {
                const { full: name } = personNames(contact.displayName);
                const at = seat(contact.userId);
                const on = at >= 0;
                const dim = full && !on;
                const numbers = !contact.sharesPrevious
                  ? "No previous numbers"
                  : p.offline
                    ? "Previous numbers load when you’re online"
                    : "Shares previous numbers";
                return (
                  <Pressable
                    key={contact.userId}
                    onPress={() => p.onToggle(contact)}
                    disabled={dim}
                    accessibilityRole="checkbox"
                    accessibilityLabel={`${name}. ${numbers}`}
                    accessibilityState={{ checked: on, disabled: dim }}
                    testID={`one-phone-partner-${contact.userId}`}
                    style={({ pressed }) => ({
                      opacity: dim ? 0.4 : pressed ? 0.6 : 1,
                    })}
                  >
                    <FlatRow
                      leading={
                        <TogetherAthleteAvatar
                          name={name}
                          avatarUrl={contact.avatarUrl}
                          size={36}
                          tone={on ? TOGETHER_PARTNER_TONES[at] : "neutral"}
                        />
                      }
                      title={name}
                      subtitle={numbers}
                      trailing={<Tick on={on} />}
                    />
                  </Pressable>
                );
              })}
            </View>
            {full && (
              <Small>
                That’s three, the most for one phone. Untick someone to swap.
              </Small>
            )}
            {p.loading && !p.contacts.length ? null : (
              <View
                flexDirection="row"
                gap={10}
                padding={12}
                marginTop={4}
                borderRadius={12}
                borderWidth={1}
                borderColor="$border"
                backgroundColor="$surface"
              >
                <IconUsers size={16} color={color.$text3} strokeWidth={1.75} />
                <Text
                  flex={1}
                  fontFamily="$body"
                  fontSize={12.5}
                  lineHeight={18}
                  color="$text2"
                >
                  <Text
                    fontFamily="$body"
                    fontWeight="600"
                    fontSize={12.5}
                    lineHeight={18}
                    color="$text"
                  >
                    Can’t see a training partner?
                  </Text>
                  {
                    " They need Train together, and “Partners can log for me” turned on in their Together settings."
                  }
                </Text>
              </View>
            )}
          </>
        )}
      </ScrollView>
      <Footer>
        {p.empty ? (
          <>
            <TogetherBtn onPress={p.onAdd}>Add a training partner</TogetherBtn>
            <GhostBtn onPress={p.onAlone} testID="one-phone-alone">
              Train on my own
            </GhostBtn>
          </>
        ) : p.selected.length ? (
          <TogetherBtn
            onPress={p.onStart}
            disabled={p.busy}
            testID="one-phone-start"
          >
            {`${p.running ? "Continue" : "Start"} with ${andNames(names)}`}
          </TogetherBtn>
        ) : (
          <DimBtn>Choose at least one partner</DimBtn>
        )}
      </Footer>
      <TogetherToast
        message={p.toast?.message ?? null}
        borderHex={tint(
          p.toast?.kind === "accepted" ? color.$success : color.$primary,
          0.35,
        )}
        icon={
          p.toast?.kind === "sent" ? (
            <IconSend size={16} color={color.$primary} strokeWidth={1.75} />
          ) : undefined
        }
      />
    </ScreenShell>
  );
}

/** Canvas `.btn.dim`: nothing to do yet. */
function DimBtn({ children }: { children: string }) {
  return (
    <View
      height={52}
      borderRadius={14}
      alignItems="center"
      justifyContent="center"
      backgroundColor="$surface2"
      accessible
      accessibilityRole="button"
      accessibilityState={{ disabled: true }}
      testID="one-phone-start"
    >
      <Text
        fontFamily="$display"
        fontWeight="600"
        fontSize={15}
        lineHeight={18}
        color="$text4"
      >
        {children}
      </Text>
    </View>
  );
}

/** Canvas `.chip`: a status in a word. */
export function StatusChip(p: {
  children: string;
  tone: "cyan" | "green" | "grey" | "amber";
  icon?: ReactNode;
}) {
  const hex = {
    cyan: color.$primary,
    green: color.$success,
    grey: color.$text3,
    amber: color.$ember,
  }[p.tone];
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={5}
      paddingVertical={6}
      paddingHorizontal={9}
      borderRadius={999}
      borderWidth={1}
      flexShrink={0}
      style={{
        borderColor: p.tone === "grey" ? color.$border2 : tint(hex, 0.4),
        backgroundColor: p.tone === "grey" ? "transparent" : tint(hex, 0.07),
      }}
    >
      {p.icon}
      <Text
        fontFamily="$display"
        fontWeight="600"
        fontSize={11}
        lineHeight={11}
        style={{ color: hex }}
      >
        {p.children}
      </Text>
    </View>
  );
}

/** Canvas A3: my QR at once, or scan theirs, without leaving the list. */
export function AddPartnerSheet(p: {
  visible: boolean;
  /** My code as a picture; absent while it loads. */
  qr?: ReactNode;
  scanner?: ReactNode;
  notice?: string;
  busy?: boolean;
  onScan(): void;
  onShareLink(): void;
  onClose(): void;
}) {
  const dismissed = useSheetDismiss(p.visible, p.onClose);
  return (
    <BottomSheet
      visible={p.visible}
      onClose={dismissed}
      height="content"
      contentPadding={{ top: 4, bottom: 28 }}
      testID="one-phone-add-sheet"
    >
      <View gap={14}>
        <View
          flexDirection="row"
          alignItems="flex-start"
          justifyContent="space-between"
          gap={12}
        >
          <SheetHeading>Add a training partner</SheetHeading>
          <TogetherPill
            onPress={p.onClose}
            accessibilityLabel="Close"
            icon={<IconX {...iconDefaults({ size: 16 })} />}
          />
        </View>
        {p.scanner ?? (
          <>
            <View
              alignSelf="center"
              width={188}
              height={188}
              padding={10}
              borderRadius={16}
              backgroundColor="$text"
              alignItems="center"
              justifyContent="center"
              accessible
              accessibilityLabel="Your QR"
            >
              {p.qr}
            </View>
            <Text
              fontFamily="$body"
              fontSize={12}
              lineHeight={17}
              color="$text3"
              textAlign="center"
            >
              They scan this with Persistence to add you.
            </Text>
            <Notice>{p.notice}</Notice>
            <View>
              <FlatRow
                first
                leading={
                  <CyanTile>
                    <IconQr {...cyan} />
                  </CyanTile>
                }
                title="Scan their QR"
                subtitle="Opens the camera"
                trailing={chevron}
                onPress={p.onScan}
                disabled={p.busy}
                testID="one-phone-scan"
              />
              <FlatRow
                leading={
                  <CyanTile>
                    <IconShareUp {...cyan} />
                  </CyanTile>
                }
                title="Share or copy your link"
                subtitle="For a partner who isn’t here"
                trailing={chevron}
                onPress={p.onShareLink}
                disabled={!p.qr}
                testID="one-phone-share"
              />
            </View>
          </>
        )}
      </View>
    </BottomSheet>
  );
}
