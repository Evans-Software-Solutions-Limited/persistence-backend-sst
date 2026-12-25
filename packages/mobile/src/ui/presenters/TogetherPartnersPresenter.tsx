import type { ReactNode } from "react";
import { Pressable, RefreshControl, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { Image } from "expo-image";
import { Ban, Copy as CopyIcon, QrCode, UserX } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenShell } from "@/ui/components/ScreenShell";
import {
  FlatRow,
  OutlineButton,
  PageButton,
  RowIcon,
  SectionHeading,
  SubTabs,
  TextAction,
} from "@/ui/components/composite";
import { BottomSheet } from "@/ui/components/foundation/BottomSheet";
import { TextInput } from "@/ui/components/foundation/TextInput";
import {
  IconClipboard,
  IconFlag,
  IconMore,
  IconSearch,
  IconShareUp,
} from "@/ui/components/icons";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { usePalette } from "@/ui/theme/ColourMode";
import { useSheetDismiss } from "@/ui/hooks/useSheetDismiss";
import {
  PartnerOnePhoneRows,
  type PartnerOnePhone,
} from "./onePhone/PartnerOnePhoneRows";
import type {
  SocialPerson,
  TemplateOffer,
} from "@/domain/ports/togetherSocial.port";
import { TogetherAthleteAvatar } from "./TogetherAthleteAvatar";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";

export interface PartnerRow extends SocialPerson {
  requestId?: string;
  outgoing?: boolean;
  personCode?: string;
}
export type PartnersTab = "Partners" | "Add";
const REASONS = ["harassment", "spam", "unsafe", "other"] as const;

export interface TogetherPartnersPresenterProps {
  tab: PartnersTab;
  onTab(value: PartnersTab): void;
  /** The camera, shown in its own sheet while scanning. */
  scanner?: ReactNode;
  onCancelScan(): void;
  /** Your QR, once your code is ready. */
  qr?: ReactNode;
  codeReady: boolean;
  /** False on a partner's link with no code of your own yet: no QR block. */
  codeOffered: boolean;
  onRetryCode(): void;
  onCopyLink(): void;
  onShareLink(): void;
  onScan(): void;
  /** The Find by name sheet. */
  finding: boolean;
  onFinding(value: boolean): void;
  code: string;
  onCode(value: string): void;
  codeValid: boolean;
  onResolve(): void;
  query: string;
  onQuery(value: string): void;
  onSearch(): void;
  busy: boolean;
  loading: boolean;
  refreshing?: boolean;
  available: boolean;
  error: string;
  notice: string;
  friends: PartnerRow[];
  requests: PartnerRow[];
  results: PartnerRow[];
  offers: TemplateOffer[];
  reporting: boolean;
  onReporting(value: boolean): void;
  selected: PartnerRow | null;
  /** The selected partner's one-phone choices (PER-254). */
  onePhone?: PartnerOnePhone;
  selectedOffer: TemplateOffer | null;
  onRefresh(): void;
  onBack(): void;
  onSelect(value: PartnerRow | null): void;
  onRequest(id: string): void;
  onDecide(id: string, decision: "accept" | "reject"): void;
  onRemove(id: string): void;
  onBlock(id: string): void;
  onReport(id: string, reason: (typeof REASONS)[number]): void;
  onOffer(value: TemplateOffer | null): void;
  onCopy(id: string): void;
}

const Copy = ({ children }: { children: ReactNode }) => (
  <Text fontFamily="$body" fontSize={13} lineHeight={18} color="$text2">
    {children}
  </Text>
);
const Alert = ({ children }: { children: string }) => (
  <Text
    fontFamily="$body"
    fontSize={13}
    lineHeight={18}
    accessibilityRole="alert"
    color="$warningText"
  >
    {children}
  </Text>
);
const name = (p: SocialPerson) =>
  p.displayName?.trim() || t("together:partner");

function Face({ person, size }: { person: PartnerRow; size: number }) {
  return person.avatarUrl ? (
    <Image
      source={{ uri: person.avatarUrl }}
      style={{ width: size, height: size, borderRadius: size / 2 }}
      contentFit="cover"
      cachePolicy="memory-disk"
      accessibilityLabel={name(person)}
    />
  ) : (
    <TogetherAthleteAvatar name={name(person)} size={size} tone="neutral" />
  );
}

/** Training partners and Add (canvas G2–G4). */
export function TogetherPartnersPresenter(p: TogetherPartnersPresenterProps) {
  const { color, pick } = usePalette();
  const t = useT();
  const insets = useSafeAreaInsets();
  const disabled = p.busy || !p.available;
  const tabLabel: Record<PartnersTab, string> = {
    Partners: t("together:audience.partners"),
    Add: t("together:partners.addTab"),
  };
  const isFriend = (person: PartnerRow) =>
    p.friends.some((f) => f.userId === person.userId);
  const standing = (person: PartnerRow) =>
    isFriend(person)
      ? t("together:partner")
      : !person.requestId
        ? t("together:partners.nameOnly")
        : person.outgoing
          ? t("together:partners.sent")
          : t("together:partners.wants");
  const incoming = p.requests.filter((r) => !r.outgoing);
  // People you invited sit with your partners until they answer.
  const partners = [...p.friends, ...p.requests.filter((r) => r.outgoing)];

  // A sheet hidden from code must not clear what was opened after it.
  const scanDismissed = useSheetDismiss(!!p.scanner, p.onCancelScan);
  const findDismissed = useSheetDismiss(p.finding, () => p.onFinding(false));
  const personDismissed = useSheetDismiss(p.selected !== null, () =>
    p.onSelect(null),
  );
  const offerDismissed = useSheetDismiss(p.selectedOffer !== null, () =>
    p.onOffer(null),
  );

  const messages = (
    <>
      {p.error !== "" && <Alert>{p.error}</Alert>}
      {p.notice !== "" && <Copy>{p.notice}</Copy>}
    </>
  );
  const results = p.results.length > 0 && (
    <View>
      {p.results.map((person, i) => (
        <FlatRow
          key={person.userId}
          first={i === 0}
          leading={<Face person={person} size={36} />}
          title={name(person)}
          detail={standing(person)}
          trailing={
            isFriend(person) ? null : (
              <TextAction
                disabled={disabled}
                accessibilityLabel={t("together:partners.inviteName", {
                  name: name(person),
                })}
                onPress={() => p.onRequest(person.userId)}
              >
                {t("together:partners.invite")}
              </TextAction>
            )
          }
        />
      ))}
    </View>
  );

  return (
    <ScreenShell
      template="pushed"
      title={t("together:partners.title")}
      onBack={p.onBack}
      backLabel={t("together:partners.back")}
      headerTestID="together-partners-header"
    >
      <View flex={1} testID="together-partners-root">
        <SubTabs
          options={[tabLabel.Partners, tabLabel.Add]}
          value={tabLabel[p.tab]}
          onChange={(label) =>
            p.onTab(label === tabLabel.Add ? "Add" : "Partners")
          }
        />
        <ScrollView
          style={{ flex: 1 }}
          refreshControl={
            <RefreshControl
              refreshing={p.refreshing ?? false}
              onRefresh={p.onRefresh}
              tintColor={color.$primaryLine}
            />
          }
          contentContainerStyle={{
            flexGrow: 1,
            paddingHorizontal: 16,
            paddingTop: 14,
            paddingBottom: insets.bottom + 20,
            gap: 16,
          }}
          keyboardShouldPersistTaps="handled"
          testID="together-partners-scroll"
        >
          {!p.finding && messages}
          {p.tab === "Partners" ? (
            <>
              {incoming.length > 0 && (
                <View>
                  <SectionHeading
                    title={t("together:partners.requests")}
                    meta={incoming.length}
                  />
                  {incoming.map((person, i) => (
                    <FlatRow
                      key={person.requestId}
                      first={i === 0}
                      leading={<Face person={person} size={36} />}
                      title={name(person)}
                      detail={t("together:partners.wants")}
                      accessibilityLabel={t("together:partners.view", {
                        name: name(person),
                      })}
                      onPress={() => p.onSelect(person)}
                      trailing={
                        <View flexDirection="row" gap={4}>
                          <TextAction
                            tone="muted"
                            disabled={disabled}
                            accessibilityLabel={t(
                              "together:partners.declineName",
                              { name: name(person) },
                            )}
                            onPress={() =>
                              p.onDecide(person.requestId!, "reject")
                            }
                          >
                            {t("together:decline")}
                          </TextAction>
                          <TextAction
                            disabled={disabled}
                            accessibilityLabel={t(
                              "together:partners.acceptName",
                              { name: name(person) },
                            )}
                            onPress={() =>
                              p.onDecide(person.requestId!, "accept")
                            }
                          >
                            {t("together:partners.accept")}
                          </TextAction>
                        </View>
                      }
                    />
                  ))}
                </View>
              )}
              {p.loading && partners.length + incoming.length === 0 ? (
                <View flex={1} alignItems="center" justifyContent="center">
                  <LoadingSpinner
                    size="lg"
                    accessibilityLabel={t("together:partners.loading")}
                  />
                </View>
              ) : (
                <View>
                  <SectionHeading
                    title={t("together:audience.partners")}
                    meta={partners.length}
                  />
                  {partners.map((person, i) => (
                    <FlatRow
                      key={person.userId}
                      first={i === 0}
                      leading={<Face person={person} size={36} />}
                      title={name(person)}
                      detail={standing(person)}
                      trailing={
                        <Pressable
                          onPress={() => p.onSelect(person)}
                          accessibilityRole="button"
                          accessibilityLabel={t("together:partners.options", {
                            name: name(person),
                          })}
                          hitSlop={6}
                        >
                          <View
                            width={36}
                            height={36}
                            alignItems="center"
                            justifyContent="center"
                          >
                            <IconMore
                              size={18}
                              color={color.$text2}
                              strokeWidth={2}
                            />
                          </View>
                        </Pressable>
                      }
                    />
                  ))}
                  {partners.length === 0 && (
                    <Copy>{t("together:partners.none")}</Copy>
                  )}
                </View>
              )}
              {p.offers.length > 0 && (
                <View>
                  <SectionHeading
                    title={t("together:partners.plans")}
                    meta={p.offers.length}
                  />
                  {p.offers.map((offer, i) => (
                    <FlatRow
                      key={offer.id}
                      first={i === 0}
                      leading={<RowIcon icon={IconClipboard} tone="neutral" />}
                      title={offer.plan.name}
                      detail={t("together:partners.planExercises", {
                        count: offer.plan.exercises.length,
                      })}
                      accessibilityLabel={t("together:waiting.reviewName", {
                        workout: offer.plan.name,
                      })}
                      disabled={disabled}
                      onPress={() => p.onOffer(offer)}
                    />
                  ))}
                </View>
              )}
            </>
          ) : (
            <>
              {p.codeOffered ? (
                <>
                  <View gap={10} alignItems="center">
                    <View
                      width={168}
                      height={168}
                      borderRadius={16}
                      alignItems="center"
                      justifyContent="center"
                      style={{
                        backgroundColor: p.qr
                          ? pick("#F4F4F8", color.$surface)
                          : color.$surface2,
                      }}
                      testID="together-partner-qr"
                    >
                      {p.qr ??
                        (p.error !== "" && !p.busy ? (
                          <TextAction
                            disabled={!p.available}
                            onPress={p.onRetryCode}
                          >
                            {t("tryAgain")}
                          </TextAction>
                        ) : (
                          <LoadingSpinner
                            size="md"
                            accessibilityLabel={t(
                              "together:partners.preparing",
                            )}
                          />
                        ))}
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
                  </View>
                  <View flexDirection="row" gap={8}>
                    <OutlineButton
                      icon={IconShareUp}
                      disabled={!p.codeReady}
                      onPress={p.onShareLink}
                    >
                      {t("together:share")}
                    </OutlineButton>
                    <OutlineButton
                      icon={CopyIcon}
                      disabled={!p.codeReady}
                      onPress={p.onCopyLink}
                    >
                      {t("together:partners.copyLink")}
                    </OutlineButton>
                  </View>
                </>
              ) : null}
              {!p.finding && results}
              <View>
                <FlatRow
                  first
                  leading={<RowIcon icon={QrCode} />}
                  title={t("together:partners.scan")}
                  detail={t("together:partners.scanDetail")}
                  disabled={disabled}
                  onPress={p.onScan}
                />
                <FlatRow
                  leading={<RowIcon icon={IconSearch} />}
                  title={t("together:partners.find")}
                  detail={t("together:partners.findDetail")}
                  onPress={() => p.onFinding(true)}
                />
              </View>
            </>
          )}
        </ScrollView>

        <BottomSheet
          testID="together-partner-scan-sheet"
          visible={!!p.scanner}
          onClose={scanDismissed}
          title={t("together:partners.scanTitle")}
          height="default"
          scrollable={false}
        >
          {p.scanner}
        </BottomSheet>

        <BottomSheet
          testID="together-partner-find-sheet"
          visible={p.finding}
          onClose={findDismissed}
          title={t("together:partners.find")}
          height="default"
        >
          <View gap={14}>
            {messages}
            <Field
              label={t("together:partners.find")}
              value={p.query}
              onChange={p.onQuery}
              placeholder={t("together:partners.search")}
              onSubmit={p.onSearch}
            />
            <Copy>{t("together:partners.findable")}</Copy>
            <PageButton
              disabled={disabled || p.query.trim().length < 2}
              onPress={p.onSearch}
            >
              {t("together:partners.searchAction")}
            </PageButton>
            {results}
            <Copy>{t("together:partners.orCode")}</Copy>
            <Field
              label={t("together:partners.code")}
              value={p.code}
              onChange={p.onCode}
              placeholder={t("together:partners.pasteCode")}
              verbatim
            />
            <PageButton
              look="outline"
              disabled={disabled || !p.codeValid}
              onPress={p.onResolve}
            >
              {t("together:partners.findByCode")}
            </PageButton>
          </View>
        </BottomSheet>

        <BottomSheet
          testID="together-partner-sheet"
          visible={p.selected !== null}
          onClose={personDismissed}
          height="content"
        >
          {p.selected && (
            <PartnerOptions
              person={p.selected}
              standing={standing(p.selected)}
              friend={isFriend(p.selected)}
              onePhone={p.onePhone}
              disabled={disabled}
              reporting={p.reporting}
              onRemove={p.onRemove}
              onBlock={p.onBlock}
              onReport={p.onReport}
              onReporting={p.onReporting}
              onDone={() => p.onSelect(null)}
            />
          )}
        </BottomSheet>

        <BottomSheet
          visible={p.selectedOffer !== null}
          onClose={offerDismissed}
          title={p.selectedOffer?.plan.name}
          height="content"
        >
          {p.selectedOffer && (
            <View gap={16}>
              <Copy>{t("together:partners.planOnly")}</Copy>
              <Copy>
                {t("together:partners.planExercises", {
                  count: p.selectedOffer.plan.exercises.length,
                })}
              </Copy>
              <PageButton
                disabled={disabled}
                onPress={() => p.onCopy(p.selectedOffer!.id)}
              >
                {t("together:partners.copyPlan")}
              </PageButton>
            </View>
          )}
        </BottomSheet>
      </View>
    </ScreenShell>
  );
}

function Field(p: {
  label: string;
  value: string;
  placeholder: string;
  onChange(value: string): void;
  onSubmit?(): void;
  /** A code: no capitals, no corrections. */
  verbatim?: boolean;
}) {
  const { color, pick } = usePalette();
  return (
    <TextInput
      accessibilityLabel={p.label}
      value={p.value}
      onChangeText={p.onChange}
      onSubmitEditing={p.onSubmit}
      autoCapitalize={p.verbatim ? "none" : undefined}
      autoCorrect={p.verbatim ? false : undefined}
      placeholder={p.placeholder}
      placeholderTextColor={color.$text3}
      style={{
        color: color.$text,
        backgroundColor: color.$surface2,
        borderRadius: 12,
        padding: 14,
      }}
    />
  );
}

/** Canvas G3 with S5's rows and wording for a partner. */
function PartnerOptions(p: {
  person: PartnerRow;
  standing: string;
  friend: boolean;
  onePhone?: PartnerOnePhone;
  disabled: boolean;
  reporting: boolean;
  onRemove(id: string): void;
  onBlock(id: string): void;
  onReport(id: string, reason: (typeof REASONS)[number]): void;
  onReporting(value: boolean): void;
  onDone(): void;
}) {
  const t = useT();
  const id = p.person.userId;
  const first = p.person.displayName?.trim().split(/\s+/)[0];
  return (
    <View gap={14}>
      <View flexDirection="row" alignItems="center" gap={12}>
        <Face person={p.person} size={52} />
        <View flex={1} minWidth={0}>
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={18}
            lineHeight={23}
            color="$text"
            accessibilityRole="header"
          >
            {name(p.person)}
          </Text>
          <Text fontFamily="$body" fontSize={12} lineHeight={17} color="$text3">
            {p.standing}
          </Text>
        </View>
      </View>
      {!first && <Copy>{t("together:partners.unnamed")}</Copy>}
      {p.reporting ? (
        <View>
          <Copy>{t("together:report.about")}</Copy>
          {REASONS.map((reason, i) => (
            <FlatRow
              key={reason}
              first={i === 0}
              title={t(`together:report.reason.${reason}`)}
              disabled={p.disabled}
              onPress={() => p.onReport(id, reason)}
            />
          ))}
          <FlatRow
            title={t("together:report.cancel")}
            titleTone="muted"
            onPress={() => p.onReporting(false)}
            trailing={null}
          />
        </View>
      ) : (
        <View>
          {p.friend && p.onePhone && (
            <PartnerOnePhoneRows
              name={p.person.displayName}
              onePhone={p.onePhone}
              disabled={p.disabled}
            />
          )}
          {p.friend && (
            <FlatRow
              first={!p.onePhone}
              leading={<RowIcon icon={UserX} tone="danger" />}
              title={t("together:partners.remove")}
              titleTone="danger"
              detail={t("together:partners.removeDetail")}
              disabled={p.disabled}
              onPress={() => p.onRemove(id)}
              trailing={null}
            />
          )}
          <FlatRow
            first={!p.friend}
            leading={<RowIcon icon={Ban} tone="danger" />}
            title={
              first
                ? t("together:block.name", { name: first })
                : t("together:block.title")
            }
            titleTone="danger"
            detail={
              p.friend
                ? t("together:block.partnerDetail")
                : t("together:block.detail")
            }
            disabled={p.disabled}
            onPress={() => p.onBlock(id)}
            trailing={null}
          />
          <FlatRow
            leading={<RowIcon icon={IconFlag} tone="neutral" />}
            title={t("together:report.title")}
            detail={t("together:report.detail")}
            disabled={p.disabled}
            onPress={() => p.onReporting(true)}
          />
        </View>
      )}
      {p.friend && !!p.onePhone?.notice && <Alert>{p.onePhone.notice}</Alert>}
      <PageButton look="outline" onPress={p.onDone}>
        {t("done")}
      </PageButton>
    </View>
  );
}
