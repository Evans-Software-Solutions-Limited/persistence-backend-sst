import { ScreenShell } from "@/ui/components/ScreenShell";
import type { ReactNode } from "react";
import { ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconShare } from "@/ui/components/icons";
import { Note } from "@/ui/presenters/coachForms/kit";
import { ErrorLine, GhostButton, PrimaryButton, Steps } from "./kit";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * C11h — Add client · 3 Invite. The personal code just for this client
 * (7 days), Share invite (the system sheet with the code and link, C7e) and
 * Copy code. Issuing a code needs a connection (C9c offline state).
 * PER-194: no QR, as the canvas draws it; Back and a finished share move on
 * to the invited client (the container does that). Brad (Dec 2026): a note
 * says the invite was emailed when the client has an address, and Done
 * leaves the flow for Clients.
 */
export type InviteView =
  | { kind: "code"; code: string; link: string; expires: string }
  | { kind: "working" }
  | { kind: "expired" }
  | { kind: "cancelled" }
  | { kind: "none" };

export type InviteStepPresenterProps = {
  clientFirst: string;
  /** The client's email: the invite was emailed there. */
  email: string | null;
  invite: InviteView;
  offline: boolean;
  busy: boolean;
  error: string | null;
  copied: boolean;
  onShare: () => void;
  onCopy: () => void;
  onIssue: () => void;
  onBack: () => void;
  onDone: () => void;
  declaration: ReactNode;
};

export function InviteStepPresenter(p: InviteStepPresenterProps) {
  const { color } = usePalette();
  const t = useT();
  const insets = useSafeAreaInsets();
  const live = p.invite.kind === "code" ? p.invite : null;
  return (
    <ScreenShell
      template="pushed"
      title={t("coach:invite.title", { name: p.clientFirst })}
      onBack={p.onBack}
      backTestID="invite-back"
      testID="invite-step"
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 24,
        }}
      >
        <View marginTop={4} marginBottom={14}>
          <Steps states={["done", "done", "current"]} />
        </View>
        {p.offline ? (
          <Note testID="invite-offline">{t("coach:refusal.offline")}</Note>
        ) : null}
        <View
          alignItems="center"
          gap={10}
          paddingTop={8}
          paddingBottom={16}
          borderBottomWidth={1}
          borderBottomColor="$border2"
        >
          {live ? (
            <>
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={12.5}
                color="$text2"
              >
                {t("coach:invite.codeOf", { name: p.clientFirst })}
              </Text>
              <Text
                fontFamily="$mono"
                fontWeight="700"
                fontSize={46}
                lineHeight={50}
                letterSpacing={5}
                color="$text"
                testID="invite-code"
                selectable
              >
                {live.code}
              </Text>
              <Text
                fontFamily="$body"
                fontSize={12.5}
                color="$text3"
                testID="invite-expires"
              >
                {t("coach:invite.justFor", {
                  name: p.clientFirst,
                  expires: live.expires,
                })}
              </Text>
              <Text
                fontFamily="$body"
                fontSize={13.5}
                lineHeight={19}
                color="$text2"
                textAlign="center"
                testID="invite-sent"
              >
                {p.email
                  ? t("coach:invite.emailed", { email: p.email })
                  : t("coach:invite.shareHint", { name: p.clientFirst })}
              </Text>
            </>
          ) : (
            <Text
              fontFamily="$body"
              fontSize={13.5}
              lineHeight={19}
              color="$text2"
              textAlign="center"
              testID="invite-state"
            >
              {p.invite.kind === "working"
                ? t("coach:invite.making", { name: p.clientFirst })
                : p.invite.kind === "expired"
                  ? t("coach:invite.expiredNamed", { name: p.clientFirst })
                  : p.invite.kind === "cancelled"
                    ? t("coach:invite.wasCancelled")
                    : t("coach:invite.noCodeNamed", { name: p.clientFirst })}
            </Text>
          )}
          {p.error ? (
            <ErrorLine testID="invite-error">{p.error}</ErrorLine>
          ) : null}
        </View>
      </ScrollView>
      <View
        paddingHorizontal={20}
        paddingTop={8}
        paddingBottom={Math.max(insets.bottom, 16) + 8}
        gap={8}
      >
        {live ? (
          <>
            <PrimaryButton
              label={t("coach:invite.shareButton")}
              icon={<IconShare size={18} color={color.$accentTrainerInk} />}
              onPress={p.onShare}
              testID="invite-share"
            />
            <GhostButton
              label={
                p.copied ? t("coach:invite.copied") : t("coach:invite.copyCode")
              }
              onPress={p.onCopy}
              height={52}
              testID="invite-copy"
            />
          </>
        ) : p.invite.kind !== "working" ? (
          <PrimaryButton
            label={
              p.invite.kind === "none"
                ? t("coach:invite.make")
                : t("coach:invite.sendNew")
            }
            onPress={p.onIssue}
            disabled={p.busy || p.offline}
            testID="invite-issue"
          />
        ) : null}
        <GhostButton
          label={t("done")}
          onPress={p.onDone}
          height={52}
          testID="invite-done"
        />
      </View>
      {p.declaration}
    </ScreenShell>
  );
}
