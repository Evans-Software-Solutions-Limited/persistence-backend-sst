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
import { usePalette } from "@/ui/theme/ColourMode";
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
import { useT } from "@/ui/hooks/useT";

/** Canvas `.cb`: 24pt r8. */
function Tick({ on }: { on: boolean }) {
  const { color, edge, wash } = usePalette();
  return (
    <View
      width={24}
      height={24}
      borderRadius={8}
      borderWidth={1.5}
      borderColor={on ? "$primaryLine" : "$controlLine"}
      backgroundColor={on ? "$primary" : "transparent"}
      alignItems="center"
      justifyContent="center"
    >
      {on && <IconCheck size={14} color={color.$ink} strokeWidth={2.5} />}
    </View>
  );
}
function CyanTile({ children }: { children: ReactNode }) {
  const { color, edge, wash } = usePalette();
  return (
    <View
      width={36}
      height={36}
      borderRadius={10}
      flexShrink={0}
      alignItems="center"
      justifyContent="center"
      style={{ backgroundColor: wash("primary", 0.1) }}
    >
      {children}
    </View>
  );
}

/** The chevron and the cyan icon look the rows on this page and its sheet share. */
function useRowIcons() {
  const { color } = usePalette();
  return {
    chevron: <IconChevronR size={16} color={color.$text4} strokeWidth={1.75} />,
    cyan: { color: color.$primaryText, size: 18, strokeWidth: 1.75 } as const,
  };
}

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
  const { color, edge, wash } = usePalette();
  const t = useT();
  const { chevron, cyan } = useRowIcons();
  const full = p.selected.length >= MAX_ONE_PHONE_PARTNERS;
  const names = p.selected.map((c) => personNames(c.displayName).first);
  const seat = (userId: string) =>
    p.selected.findIndex((c) => c.userId === userId);
  return (
    <ScreenShell
      template="pushed"
      onBack={p.onBack}
      backLabel={t("together:onePhone.pick.back")}
      testID="one-phone-partners"
      action={
        <Text
          fontFamily="$mono"
          fontSize={13}
          lineHeight={18}
          color="$text3"
          paddingRight={12}
        >
          {t("together:count.of", {
            number: p.selected.length,
            total: MAX_ONE_PHONE_PARTNERS,
          })}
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
          <TogetherEyebrow>{t("together:onePhone.name")}</TogetherEyebrow>
          <Text
            fontFamily="$display"
            fontWeight="800"
            fontSize={30}
            lineHeight={36}
            letterSpacing={-1}
            color="$text"
            accessibilityRole="header"
          >
            {t("together:onePhone.pick.title")}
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
              {t("together:onePhone.pick.none")}
            </Text>
            <Text
              fontFamily="$body"
              fontSize={14}
              lineHeight={21}
              color="$text2"
              textAlign="center"
            >
              {t("together:onePhone.pick.noneBody")}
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
                  color={color.$emberText}
                  strokeWidth={1.75}
                />
                <Text
                  flex={1}
                  fontFamily="$body"
                  fontSize={12.5}
                  lineHeight={18}
                  color="$text2"
                >
                  {t("together:onePhone.pick.offline")}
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
                placeholder={t("together:onePhone.pick.search")}
                placeholderTextColor={color.$text3}
                accessibilityLabel={t("together:onePhone.pick.search")}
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
                title={t("together:partners.addTraining")}
                subtitle={t("together:partners.addDetail")}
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
                    subtitle={t("together:onePhone.pick.waiting", {
                      name: first,
                    })}
                    trailing={
                      <StatusChip tone="cyan">
                        {t("together:onePhone.pick.invited")}
                      </StatusChip>
                    }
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
                  ? t("together:onePhone.pick.noNumbers")
                  : p.offline
                    ? t("together:onePhone.pick.numbersOnline")
                    : t("together:onePhone.pick.numbers");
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
            {full && <Small>{t("together:onePhone.pick.full")}</Small>}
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
                    {t("together:onePhone.pick.missing")}
                  </Text>
                  {` ${t("together:onePhone.pick.missingBody")}`}
                </Text>
              </View>
            )}
          </>
        )}
      </ScrollView>
      <Footer>
        {p.empty ? (
          <>
            <TogetherBtn onPress={p.onAdd}>
              {t("together:partners.addTraining")}
            </TogetherBtn>
            <GhostBtn onPress={p.onAlone} testID="one-phone-alone">
              {t("together:onePhone.pick.alone")}
            </GhostBtn>
          </>
        ) : p.selected.length ? (
          <TogetherBtn
            onPress={p.onStart}
            disabled={p.busy}
            testID="one-phone-start"
          >
            {t(
              p.running
                ? "together:onePhone.pick.continue"
                : "together:onePhone.pick.start",
              { names: andNames(names) },
            )}
          </TogetherBtn>
        ) : (
          <DimBtn>{t("together:onePhone.pick.atLeastOne")}</DimBtn>
        )}
      </Footer>
      <TogetherToast
        message={p.toast?.message ?? null}
        borderHex={edge(
          p.toast?.kind === "accepted" ? "success" : "primary",
          0.35,
        )}
        icon={
          p.toast?.kind === "sent" ? (
            <IconSend size={16} color={color.$primaryText} strokeWidth={1.75} />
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

const CHIP_ACCENT = {
  cyan: "primary",
  green: "success",
  grey: null,
  amber: "ember",
} as const;
/** Canvas `.chip`: a status in a word. */
export function StatusChip(p: {
  children: string;
  tone: "cyan" | "green" | "grey" | "amber";
  icon?: ReactNode;
}) {
  const { color, edge, wash } = usePalette();
  const text = {
    cyan: color.$primaryText,
    green: color.$successText,
    grey: color.$text3,
    amber: color.$emberText,
  }[p.tone];
  const accent = CHIP_ACCENT[p.tone];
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
        borderColor: accent ? edge(accent, 0.4) : color.$border2,
        backgroundColor: accent ? wash(accent, 0.07) : "transparent",
      }}
    >
      {p.icon}
      <Text
        fontFamily="$display"
        fontWeight="600"
        fontSize={11}
        lineHeight={11}
        style={{ color: text }}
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
  const { pick } = usePalette();
  const { chevron, cyan } = useRowIcons();
  const t = useT();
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
          <SheetHeading>{t("together:partners.addTraining")}</SheetHeading>
          <TogetherPill
            onPress={p.onClose}
            accessibilityLabel={t("close")}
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
              backgroundColor={pick("$text", "$surface")}
              alignItems="center"
              justifyContent="center"
              accessible
              accessibilityLabel={t("together:partners.yourQr")}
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
              {t("together:partners.scanThis")}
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
                title={t("together:partners.scan")}
                subtitle={t("together:partners.scanDetail")}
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
                title={t("together:partners.shareLink")}
                subtitle={t("together:partners.shareLinkDetail")}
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
