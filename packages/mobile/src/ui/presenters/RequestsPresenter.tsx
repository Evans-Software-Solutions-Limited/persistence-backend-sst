import { t } from "@persistence/i18n";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { RefreshControl, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { Avatar, Btn, Card } from "@/ui/components/foundation";
import { ErrorState, PLogoDrawLoader } from "@/ui/components";
import { IconUser } from "@/ui/components/icons";
import { initialsOf } from "@/shared/utils";
import type { ApiError } from "@/shared/errors";
import type { ClientTrainerRelationship } from "@/domain/models/clientRelationship";
import { DataSharingConsentSheet } from "@/ui/presenters/DataSharingConsentSheet";
import { useT } from "@/ui/hooks/useT";

/**
 * <RequestsPresenter> — incoming coach requests the client can accept or
 * decline (10-trainer-features). Reached from the `pt_request` /
 * `physio_request` notification deeplink (persistencemobile://requests).
 * Pure presentational; mirrors the You/Coach surfaces (HeaderBar + Cards +
 * trainer-tone accents).
 */

export type RequestsPresenterProps = {
  requests: ClientTrainerRelationship[];
  pendingIds: ReadonlySet<string>;
  isLoading: boolean;
  isRefreshing: boolean;
  error?: ApiError | null;
  onRefresh: () => void;
  onBack: () => void;
  onAccept: (relationshipId: string) => void;
  onDecline: (relationshipId: string) => void;
  /** 28-coach-data-sharing-consent: drives <DataSharingConsentSheet>, opened by `onAccept`. */
  consentVisible: boolean;
  onConsentClose: () => void;
  onConsentConfirm: () => void;
  isConsentSubmitting: boolean;
};

/** Human label for a trainer role. */
export function roleLabel(role: string | null): string {
  switch (role) {
    case "physiotherapist":
      return t("coach:trainer.physio");
    case "personal_trainer":
      return t("coach:trainer.personal");
    case "admin":
      return t("coach:trainer.coach");
    default:
      return t("coach:trainer.trainer");
  }
}

function RequestCard({
  request,
  busy,
  onAccept,
  onDecline,
}: {
  request: ClientTrainerRelationship;
  busy: boolean;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const t = useT();
  return (
    <Card testID={`request-card-${request.relationshipId}`}>
      <View flexDirection="row" alignItems="center" gap={12}>
        <Avatar
          size={44}
          tone="trainer"
          initials={initialsOf(request.trainerName) || "?"}
        />
        <View flex={1}>
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={16}
            color="$text"
          >
            {request.trainerName}
          </Text>
          <Text fontSize={12.5} color="$text3" marginTop={2}>
            {roleLabel(request.trainerRole)}
            {request.relationshipReason
              ? ` · ${request.relationshipReason}`
              : ""}
          </Text>
        </View>
      </View>
      <View flexDirection="row" gap={10} marginTop={14}>
        <View flex={1}>
          <Btn
            variant="filled"
            tone="trainer"
            full
            disabled={busy}
            onPress={onAccept}
            testID={`request-accept-${request.relationshipId}`}
          >
            {t("coach:requests.accept")}
          </Btn>
        </View>
        <View flex={1}>
          <Btn
            variant="ghost"
            tone="error"
            full
            disabled={busy}
            onPress={onDecline}
            testID={`request-decline-${request.relationshipId}`}
          >
            {t("coach:answers.decline")}
          </Btn>
        </View>
      </View>
    </Card>
  );
}

export function RequestsPresenter(props: RequestsPresenterProps) {
  const t = useT();
  const {
    requests,
    pendingIds,
    isLoading,
    isRefreshing,
    error,
    onRefresh,
    onBack,
    onAccept,
    onDecline,
    consentVisible,
    onConsentClose,
    onConsentConfirm,
    isConsentSubmitting,
  } = props;
  const hasAny = requests.length > 0;

  if (isLoading && !hasAny) {
    return (
      <ScreenShell
        template="pushed"
        title={t("coach:requests.title")}
        onBack={onBack}
        testID="requests-loader"
      >
        <View flex={1} alignItems="center" justifyContent="center">
          <PLogoDrawLoader />
        </View>
      </ScreenShell>
    );
  }
  if (error && !hasAny) {
    return (
      <ScreenShell
        template="pushed"
        title={t("coach:requests.title")}
        onBack={onBack}
        testID="requests-error-state"
      >
        <ErrorState message={t("coach:requests.failed")} onRetry={onRefresh} />
      </ScreenShell>
    );
  }

  return (
    <ScreenShell
      template="pushed"
      title={t("coach:requests.title")}
      onBack={onBack}
    >
      <ScrollView
        testID="requests-scroll"
        contentContainerStyle={{ padding: 20, paddingBottom: 140, gap: 12 }}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} />
        }
      >
        {!hasAny ? (
          <View
            alignItems="center"
            justifyContent="center"
            paddingVertical={64}
            gap={12}
            testID="requests-empty"
          >
            <IconUser size={32} />
            <Text
              fontFamily="$display"
              fontWeight="700"
              fontSize={17}
              color="$text"
            >
              {t("coach:requests.none")}
            </Text>
            <Text fontSize={13} color="$text3" textAlign="center">
              {t("coach:requests.noneBody")}
            </Text>
          </View>
        ) : (
          requests.map((r) => (
            <RequestCard
              key={r.relationshipId}
              request={r}
              busy={pendingIds.has(r.relationshipId)}
              onAccept={() => onAccept(r.relationshipId)}
              onDecline={() => onDecline(r.relationshipId)}
            />
          ))
        )}
      </ScrollView>
      <DataSharingConsentSheet
        visible={consentVisible}
        onClose={onConsentClose}
        onConfirm={onConsentConfirm}
        isSubmitting={isConsentSubmitting}
        confirmLabel={t("coach:requests.accept")}
        testIDPrefix="requests"
      />
    </ScreenShell>
  );
}
