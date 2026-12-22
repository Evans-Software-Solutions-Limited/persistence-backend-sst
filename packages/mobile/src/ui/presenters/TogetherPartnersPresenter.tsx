import type { ReactNode } from "react";
import { Pressable, RefreshControl, ScrollView } from "react-native";
import { Text, View, useTheme } from "@tamagui/core";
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
import { color } from "@/ui/theme/tokens";
import type {
  SocialPerson,
  TemplateOffer,
} from "@/domain/ports/togetherSocial.port";
import { TogetherAthleteAvatar } from "./TogetherAthleteAvatar";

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
    color="$warning"
  >
    {children}
  </Text>
);
const name = (p: SocialPerson) => p.displayName?.trim() || "Training partner";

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
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const disabled = p.busy || !p.available;
  const isFriend = (person: PartnerRow) =>
    p.friends.some((f) => f.userId === person.userId);
  const standing = (person: PartnerRow) =>
    isFriend(person)
      ? "Training partner"
      : !person.requestId
        ? "Name and photo only"
        : person.outgoing
          ? "Invitation sent"
          : "Wants to be a training partner";
  const incoming = p.requests.filter((r) => !r.outgoing);
  // People you invited sit with your partners until they answer.
  const partners = [...p.friends, ...p.requests.filter((r) => r.outgoing)];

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
                accessibilityLabel={`Invite ${name(person)} as a training partner`}
                onPress={() => p.onRequest(person.userId)}
              >
                Invite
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
      title="Training partners"
      onBack={p.onBack}
      backLabel="Go back"
      headerTestID="together-partners-header"
    >
      <View flex={1} testID="together-partners-root">
        <SubTabs
          options={["Partners", "Add"] as const}
          value={p.tab}
          onChange={p.onTab}
        />
        <ScrollView
          style={{ flex: 1 }}
          refreshControl={
            <RefreshControl
              refreshing={p.refreshing ?? false}
              onRefresh={p.onRefresh}
              tintColor={theme.primary.val}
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
                    title="Wants to be a partner"
                    meta={incoming.length}
                  />
                  {incoming.map((person, i) => (
                    <FlatRow
                      key={person.requestId}
                      first={i === 0}
                      leading={<Face person={person} size={36} />}
                      title={name(person)}
                      detail="Wants to be a training partner"
                      accessibilityLabel={`View ${name(person)}`}
                      onPress={() => p.onSelect(person)}
                      trailing={
                        <View flexDirection="row" gap={4}>
                          <TextAction
                            tone="muted"
                            disabled={disabled}
                            accessibilityLabel={`Decline ${name(person)}`}
                            onPress={() =>
                              p.onDecide(person.requestId!, "reject")
                            }
                          >
                            Decline
                          </TextAction>
                          <TextAction
                            disabled={disabled}
                            accessibilityLabel={`Accept ${name(person)}`}
                            onPress={() =>
                              p.onDecide(person.requestId!, "accept")
                            }
                          >
                            Accept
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
                    accessibilityLabel="Loading training partners"
                  />
                </View>
              ) : (
                <View>
                  <SectionHeading title="Partners" meta={partners.length} />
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
                          accessibilityLabel={`Options for ${name(person)}`}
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
                    <Copy>No training partners yet.</Copy>
                  )}
                </View>
              )}
              {p.offers.length > 0 && (
                <View>
                  <SectionHeading
                    title="Shared workout plans"
                    meta={p.offers.length}
                  />
                  {p.offers.map((offer, i) => (
                    <FlatRow
                      key={offer.id}
                      first={i === 0}
                      leading={<RowIcon icon={IconClipboard} tone="neutral" />}
                      title={offer.plan.name}
                      detail={`${offer.plan.exercises.length} exercises`}
                      accessibilityLabel={`Review ${offer.plan.name}`}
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
                        backgroundColor: p.qr ? "#F4F4F8" : color.$surface2,
                      }}
                      testID="together-partner-qr"
                    >
                      {p.qr ??
                        (p.error !== "" && !p.busy ? (
                          <TextAction
                            disabled={!p.available}
                            onPress={p.onRetryCode}
                          >
                            Try again
                          </TextAction>
                        ) : (
                          <LoadingSpinner
                            size="md"
                            accessibilityLabel="Preparing your code"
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
                      They scan this with Persistence to add you.
                    </Text>
                  </View>
                  <View flexDirection="row" gap={8}>
                    <OutlineButton
                      icon={IconShareUp}
                      disabled={!p.codeReady}
                      onPress={p.onShareLink}
                    >
                      Share
                    </OutlineButton>
                    <OutlineButton
                      icon={CopyIcon}
                      disabled={!p.codeReady}
                      onPress={p.onCopyLink}
                    >
                      Copy link
                    </OutlineButton>
                  </View>
                </>
              ) : null}
              {!p.finding && results}
              <View>
                <FlatRow
                  first
                  leading={<RowIcon icon={QrCode} />}
                  title="Scan their QR"
                  detail="Opens the camera"
                  disabled={disabled}
                  onPress={p.onScan}
                />
                <FlatRow
                  leading={<RowIcon icon={IconSearch} />}
                  title="Find by name"
                  detail="Search people who allow it"
                  onPress={() => p.onFinding(true)}
                />
              </View>
            </>
          )}
        </ScrollView>

        <BottomSheet
          testID="together-partner-scan-sheet"
          visible={!!p.scanner}
          onClose={p.onCancelScan}
          title="Scan partner QR"
          height="default"
          scrollable={false}
        >
          {p.scanner}
        </BottomSheet>

        <BottomSheet
          testID="together-partner-find-sheet"
          visible={p.finding}
          onClose={() => p.onFinding(false)}
          title="Find by name"
          height="default"
        >
          <View gap={14}>
            {messages}
            <Field
              label="Find by name"
              value={p.query}
              onChange={p.onQuery}
              placeholder="Search for a training partner"
              onSubmit={p.onSearch}
            />
            <Copy>
              Only people who have turned on being findable appear. A name alone
              never reveals somebody who has not.
            </Copy>
            <PageButton
              disabled={disabled || p.query.trim().length < 2}
              onPress={p.onSearch}
            >
              Search
            </PageButton>
            {results}
            <Copy>
              or use a partner’s code or QR, including when name search is off.
            </Copy>
            <Field
              label="Partner code"
              value={p.code}
              onChange={p.onCode}
              placeholder="Paste partner code"
              verbatim
            />
            <PageButton
              look="outline"
              disabled={disabled || !p.codeValid}
              onPress={p.onResolve}
            >
              Find by code
            </PageButton>
          </View>
        </BottomSheet>

        <BottomSheet
          testID="together-partner-sheet"
          visible={p.selected !== null}
          onClose={() => p.onSelect(null)}
          height="content"
        >
          {p.selected && (
            <PartnerOptions
              person={p.selected}
              standing={standing(p.selected)}
              friend={isFriend(p.selected)}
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
          onClose={() => p.onOffer(null)}
          title={p.selectedOffer?.plan.name}
          height="content"
        >
          {p.selectedOffer && (
            <View gap={16}>
              <Copy>
                Plan only — no loads or results. Save an independent copy to
                your workouts.
              </Copy>
              <Copy>{p.selectedOffer.plan.exercises.length} exercises</Copy>
              <PageButton
                disabled={disabled}
                onPress={() => p.onCopy(p.selectedOffer!.id)}
              >
                Save my own copy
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

/** Canvas G3: who they are, then Remove and Block. */
function PartnerOptions(p: {
  person: PartnerRow;
  standing: string;
  friend: boolean;
  disabled: boolean;
  reporting: boolean;
  onRemove(id: string): void;
  onBlock(id: string): void;
  onReport(id: string, reason: (typeof REASONS)[number]): void;
  onReporting(value: boolean): void;
  onDone(): void;
}) {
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
      {!first && (
        <Copy>
          This person has not added a display name yet. Confirm their identity
          with them before accepting.
        </Copy>
      )}
      {p.reporting ? (
        <View>
          <Copy>Report privately to the Persistence team</Copy>
          {REASONS.map((reason, i) => (
            <FlatRow
              key={reason}
              first={i === 0}
              title={`Report ${reason}`}
              disabled={p.disabled}
              onPress={() => p.onReport(id, reason)}
            />
          ))}
          <FlatRow
            title="Cancel report"
            titleTone="muted"
            onPress={() => p.onReporting(false)}
            trailing={null}
          />
        </View>
      ) : (
        <View>
          {p.friend && (
            <FlatRow
              first
              leading={<RowIcon icon={UserX} tone="danger" />}
              title="Remove partner"
              titleTone="danger"
              detail="You both stop being partners. Unused invites and plan offers are cancelled."
              disabled={p.disabled}
              onPress={() => p.onRemove(id)}
              trailing={null}
            />
          )}
          <FlatRow
            first={!p.friend}
            leading={<RowIcon icon={Ban} tone="danger" />}
            title={first ? `Block ${first}` : "Block"}
            titleTone="danger"
            detail="Takes effect now. Ends shared access both ways. Unblock in Together settings."
            disabled={p.disabled}
            onPress={() => p.onBlock(id)}
            trailing={null}
          />
          <FlatRow
            leading={<RowIcon icon={IconFlag} tone="neutral" />}
            title="Report"
            detail="Privately, to the Persistence team"
            disabled={p.disabled}
            onPress={() => p.onReporting(true)}
          />
        </View>
      )}
      <PageButton look="outline" onPress={p.onDone}>
        Done
      </PageButton>
    </View>
  );
}
