import { Text, View } from "@tamagui/core";

import { Btn } from "@/ui/components/foundation";
import { IconPlus } from "@/ui/components/icons";
import type { ClientResource } from "@/domain/models/coachResources";
import {
  openedLabel,
  sharedLine,
} from "@/domain/services/coachResources.service";
import { Note } from "@/ui/presenters/coachForms/kit";
import { OpenedPill, ResourceRow } from "./resourceKit";
import { useT } from "@/ui/hooks/useT";

/**
 * C3.7b — the client's Resources tab on iPhone: what they have and whether
 * they opened it, then "Add resources" (the C3.7c sheet). Tapping a row
 * offers Remove. While the coach has Resources switched off for this client
 * (C3.9, PER-150) the list stays and can be pruned, but sharing is refused.
 */
export type ClientResourcesTabPresenterProps = {
  firstName: string;
  rows: ClientResource[] | null;
  offline: boolean;
  /** A queued share the server refused with 403 `resources_off`. */
  refused: boolean;
  notice: string | null;
  onAdd: () => void;
  onRow: (row: ClientResource) => void;
  onDismissRefused: () => void;
  onDismissNotice: () => void;
};

export function ClientResourcesTabPresenter(
  p: ClientResourcesTabPresenterProps,
) {
  const t = useT();
  return (
    <View paddingHorizontal={20} testID="client-resources">
      {p.offline ? (
        <Note testID="client-resources-offline">
          {t("coachTools:resources.clientOffline")}
        </Note>
      ) : null}
      {p.refused ? (
        <Note onDismiss={p.onDismissRefused} testID="client-resources-refused">
          {t("coachTools:resources.offThat", { name: p.firstName })}
        </Note>
      ) : null}
      {p.notice ? (
        <Note onDismiss={p.onDismissNotice} testID="client-resources-notice">
          {p.notice}
        </Note>
      ) : null}
      <View marginTop={12}>
        {p.rows === null ? (
          <Text
            fontFamily="$body"
            fontSize={13}
            color="$text3"
            testID="client-resources-loading"
          >
            {t("coachTools:resources.loading")}
          </Text>
        ) : p.rows.length === 0 ? (
          <Text
            fontFamily="$body"
            fontSize={13}
            lineHeight={18}
            color="$text3"
            testID="client-resources-empty"
          >
            {t("coachTools:resources.nothingShared", { name: p.firstName })}
          </Text>
        ) : (
          p.rows.map((row) => (
            <ResourceRow
              key={row.assignmentId}
              kind={row.resource.kind}
              mime={row.resource.mime}
              title={row.resource.title}
              subtitle={sharedLine(row)}
              right={
                <OpenedPill
                  opened={!!row.openedAt}
                  label={openedLabel(row)}
                  testID={`client-resource-${row.assignmentId}-opened`}
                />
              }
              chevron
              onPress={() => p.onRow(row)}
              accessibilityLabel={`${row.resource.title}, ${openedLabel(row).toLowerCase()}`}
              testID={`client-resource-${row.assignmentId}`}
            />
          ))
        )}
      </View>
      <View marginTop={16} alignItems="flex-end">
        <Btn
          variant="filled"
          tone="trainer"
          icon={<IconPlus size={16} />}
          onPress={p.onAdd}
          testID="client-resources-add"
        >
          {t("coachTools:resources.add")}
        </Btn>
      </View>
    </View>
  );
}
