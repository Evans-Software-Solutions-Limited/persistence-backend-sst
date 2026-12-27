import { ScreenShell } from "@/ui/components/ScreenShell";
import { Pressable, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";
import { Btn } from "@/ui/components/foundation";
import { usePalette } from "@/ui/theme/ColourMode";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import {
  sharingAreasNote,
  type SharingArea,
  type SharingAreas,
} from "@/domain/models/sharingAreas";
import { CoachAvatar, WarnNote } from "./coaching/coachingKit";
import { CheckBox, SharingAreaRows } from "./coaching/SharingAreaRows";
import { useT } from "@/ui/hooks/useT";

/**
 * <InvitePreviewPresenter> — canvas C11j (C7g consent + what's ready),
 * signed off 18 Nov. Shown after a code is entered and previewed
 * (`GET /invites/:code/preview`), before anything is shared.
 *
 * Consent (PER-212, Brad 5 Dec): the "<coach> can see" rows are tickable,
 * one per area (C11j plus C7g's "Habits and steps"), none ticked to start.
 * The explicit "I agree" tick stays alongside them, never pre-ticked, and
 * gates "Accept and start" (28-coach-data-sharing-consent, UK GDPR
 * Art 9(2)(a); brief rule 3).
 *
 * Pure: the container owns the preview, the ticks, connectivity and the
 * accept call.
 */

export type InvitePreviewPresenterProps = {
  coachName: string;
  /** First name for the section headings ("Ellie has ready for you"). */
  coachFirstName: string;
  initials: string;
  /** "Lean bulk programme · 2 forms · …"; empty hides the section. */
  readyLine: string;
  agreed: boolean;
  /** PER-212: the area rows' ticks. */
  areas: SharingAreas;
  onToggleArea(area: SharingArea): void;
  /** "Share everything" ticked (true) or cleared (false). */
  onToggleAllAreas(on: boolean): void;
  isSubmitting: boolean;
  isOffline: boolean;
  /** The code ran out while this screen was open. */
  isExpired: boolean;
  /** Inline accept failure (seat cap, already connected, …). */
  errorMessage: string;
  onToggleAgree(): void;
  onAccept(): void;
  onCancel(): void;
  onOpenPrivacyPolicy(): void;
};

export function InvitePreviewPresenter(p: InvitePreviewPresenterProps) {
  const t = useT();
  const { color } = usePalette();
  const insets = useSafeAreaInsets();
  const canAccept = p.agreed && !p.isSubmitting && !p.isOffline && !p.isExpired;

  return (
    <ScreenShell
      template="pushed"
      title={t("coach:join.title")}
      onBack={p.onCancel}
      backLabel={t("cancel")}
      backTestID="invite-preview-cancel"
    >
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 16,
          paddingBottom: 140,
        }}
        testID="invite-preview"
      >
        <View alignItems="center" gap={8}>
          <CoachAvatar initials={p.initials} size={64} fontSize={20} />

          <Text
            fontFamily="$display"
            fontWeight="800"
            fontSize={26}
            lineHeight={32}
            letterSpacing={-0.6}
            color="$text"
            textAlign="center"
            accessibilityRole="header"
          >
            {t("coach:join.wants", { name: p.coachName })}
          </Text>
          <Text
            fontFamily="$body"
            fontSize={13.5}
            lineHeight={19}
            color="$text2"
            textAlign="center"
          >
            {t("coach:join.leaveAnyTime")}
          </Text>
        </View>

        {p.readyLine !== "" && (
          <View testID="invite-preview-ready">
            <SectionHead>
              {t("coach:join.hasReady", { name: p.coachFirstName })}
            </SectionHead>
            <Text
              fontFamily="$body"
              fontSize={13}
              lineHeight={19}
              color="$text2"
              marginTop={4}
            >
              {p.readyLine}
            </Text>
          </View>
        )}

        <SectionHead>
          {t("coach:share.canSee", { name: p.coachFirstName })}
        </SectionHead>
        <SharingAreaRows
          areas={p.areas}
          onToggle={p.onToggleArea}
          onToggleAll={p.onToggleAllAreas}
          disabled={p.isSubmitting}
          testIDPrefix="invite-preview"
          coachFirstName={p.coachFirstName}
        />
        {/* PER-239 PR 2: the signed-off line under the rows. */}
        <Text
          marginTop={8}
          fontFamily="$body"
          fontSize={12.5}
          lineHeight={18}
          color="$text3"
          testID="invite-preview-areas-note"
        >
          {sharingAreasNote(p.coachFirstName)}
        </Text>

        <Pressable
          onPress={p.onToggleAgree}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: p.agreed }}
          accessibilityLabel={t("coach:join.agree", { name: p.coachFirstName })}
          testID="invite-preview-agree"
          style={{ marginTop: 16 }}
        >
          <View flexDirection="row" alignItems="center" gap={12} minHeight={44}>
            <Text
              flex={1}
              fontFamily="$body"
              fontWeight="600"
              fontSize={14}
              lineHeight={20}
              color="$text"
            >
              {t("coach:join.agree", { name: p.coachFirstName })}
            </Text>
            <CheckBox checked={p.agreed} />
          </View>
        </Pressable>
        <Pressable
          onPress={p.onOpenPrivacyPolicy}
          accessibilityRole="link"
          testID="invite-preview-privacy"
          style={{ minHeight: 44, justifyContent: "center" }}
        >
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={13}
            color="$accentTrainerText"
            textDecorationLine="underline"
          >
            {t("coach:join.privacy")}
          </Text>
        </Pressable>
      </ScrollView>

      <View
        position="absolute"
        left={20}
        right={20}
        bottom={Math.max(insets.bottom, 20) + 14}
        gap={10}
      >
        {p.isOffline ? (
          <WarnNote testID="invite-preview-offline">
            {t("coach:join.acceptOffline")}
          </WarnNote>
        ) : p.isExpired ? (
          <WarnNote testID="invite-preview-expired">
            {t("coach:join.expired", { name: p.coachFirstName })}
          </WarnNote>
        ) : p.errorMessage !== "" ? (
          <WarnNote testID="invite-preview-error">{p.errorMessage}</WarnNote>
        ) : null}
        <View flexDirection="row" gap={8}>
          <View flex={1}>
            <Btn
              variant="outline"
              tone="primary"
              size="lg"
              full
              onPress={p.onCancel}
              testID="invite-preview-not-now"
            >
              {t("coach:join.notNow")}
            </Btn>
          </View>
          <View flex={1.6}>
            <Btn
              variant="filled"
              tone="primary"
              size="lg"
              full
              disabled={!canAccept}
              onPress={p.onAccept}
              icon={
                p.isSubmitting ? (
                  <LoadingSpinner
                    size="sm"
                    color={color.$primaryInk}
                    accessibilityLabel={t("coach:join.accepting")}
                  />
                ) : undefined
              }
              testID="invite-preview-accept"
            >
              {t("coach:join.accept")}
            </Btn>
          </View>
        </View>
      </View>
    </ScreenShell>
  );
}

/** Canvas: 14.5px `.st` heading over a hairline. */
function SectionHead(p: { children: string }) {
  return (
    <View
      marginTop={14}
      paddingTop={12}
      borderTopWidth={1}
      borderTopColor="$border2"
    >
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={14.5}
        lineHeight={20}
        color="$text"
        accessibilityRole="header"
      >
        {p.children}
      </Text>
    </View>
  );
}
