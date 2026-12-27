import { Pressable, RefreshControl, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";

import { BottomSheet, Btn } from "@/ui/components/foundation";
import { IconLink, IconPlus } from "@/ui/components/icons";
import type { CoachResource } from "@/domain/models/coachResources";
import {
  dayMonth,
  resourceMeta,
} from "@/domain/services/coachResources.service";
import { Note } from "@/ui/presenters/coachForms/kit";
import { ResourceRow, SearchField, SmallButton, TickBox } from "./resourceKit";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

export type ResourceFilter = "all" | "file" | "link";

const FILTERS = [
  { key: "all", text: "coachTools:assign.all" },
  { key: "file", text: "coachTools:resources.filterFiles" },
  { key: "link", text: "coachTools:resources.filterLinks" },
] as const satisfies readonly { key: ResourceFilter; text: string }[];

/**
 * Library → Resources on iPhone (C5c's Resources segment, C5b's content):
 * search, All · Files · Links, the list with who has each resource (PER-155,
 * no open counts), Upload and Add link. Tapping a resource offers Share
 * (with several clients) and Delete.
 */
export function ResourcesLibraryPresenter(p: {
  rows: CoachResource[] | null;
  counts: Record<ResourceFilter, number>;
  filter: ResourceFilter;
  onFilter: (f: ResourceFilter) => void;
  query: string;
  onQuery: (q: string) => void;
  offline: boolean;
  notice: string | null;
  onDismissNotice: () => void;
  isRefreshing: boolean;
  onRefresh: () => void;
  onUpload: () => void;
  onLink: () => void;
  onRow: (r: CoachResource) => void;
  /**
   * PER-155: "Shared with Sam, Lena +2" / "Not shared yet" for a resource,
   * or null while that isn't known (never loaded).
   */
  sharedWith: (r: CoachResource) => { text: string; shared: boolean } | null;
}) {
  const { color, edge, wash } = usePalette();
  const t = useT();
  return (
    <ScrollView
      contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 120 }}
      refreshControl={
        <RefreshControl refreshing={p.isRefreshing} onRefresh={p.onRefresh} />
      }
      testID="resources-library"
    >
      <View flexDirection="row" gap={8} marginTop={4} marginBottom={12}>
        <SmallButton
          label={t("coachTools:resources.addLink")}
          icon={<IconLink size={16} color={color.$text} />}
          onPress={p.onLink}
          testID="resources-library-link"
        />
        <SmallButton
          label={t("coachTools:resources.upload")}
          filled
          icon={<IconPlus size={16} color={color.$accentTrainerInk} />}
          onPress={p.onUpload}
          disabled={p.offline}
          testID="resources-library-upload"
        />
      </View>
      <SearchField
        value={p.query}
        onChangeText={p.onQuery}
        placeholder={t("coachTools:resources.search")}
        testID="resources-library-search"
      />
      <View flexDirection="row" gap={8} marginTop={12}>
        {FILTERS.map((f) => {
          const on = p.filter === f.key;
          return (
            <Pressable
              key={f.key}
              onPress={() => p.onFilter(f.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={t("coachTools:resources.filterLabel", {
                filter: t(f.text),
                number: p.counts[f.key],
              })}
              testID={`resources-library-filter-${f.key}`}
            >
              <View
                height={34}
                paddingHorizontal={13}
                borderRadius={9999}
                borderWidth={1}
                borderColor={on ? edge("accentTrainer", 0.5) : "$border2"}
                backgroundColor={on ? wash("accentTrainer", 0.14) : "$surface"}
                flexDirection="row"
                alignItems="center"
                gap={6}
              >
                <Text
                  fontFamily="$body"
                  fontWeight="600"
                  fontSize={13}
                  color={on ? "$text" : "$text2"}
                >
                  {t(f.text)}
                </Text>
                <Text
                  fontFamily="$mono"
                  fontWeight="600"
                  fontSize={12}
                  color="$text3"
                >
                  {p.counts[f.key]}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      {p.offline ? (
        <Note testID="resources-library-offline">
          {t("coachTools:resources.libraryOffline")}
        </Note>
      ) : null}
      {p.notice ? (
        <Note onDismiss={p.onDismissNotice} testID="resources-library-notice">
          {p.notice}
        </Note>
      ) : null}
      <View marginTop={8}>
        {p.rows === null ? (
          <Text
            marginTop={12}
            fontFamily="$body"
            fontSize={13}
            color="$text3"
            testID="resources-library-loading"
          >
            {t("coachTools:resources.loading")}
          </Text>
        ) : p.rows.length === 0 ? (
          <Text
            marginTop={12}
            fontFamily="$body"
            fontSize={13}
            lineHeight={18}
            color="$text3"
            testID="resources-library-empty"
          >
            {p.counts.all === 0
              ? t("coachTools:resources.none")
              : t("coachTools:resources.noMatch")}
          </Text>
        ) : (
          p.rows.map((r) => {
            const shared = p.sharedWith(r);
            const subtitle = t("coachTools:resources.addedOn", {
              meta: resourceMeta(r),
              date: dayMonth(r.createdAt),
            });
            return (
              <ResourceRow
                key={r.id}
                kind={r.kind}
                mime={r.mime}
                title={r.title}
                subtitle={subtitle}
                detail={shared?.text ?? null}
                detailAccent={shared?.shared ?? false}
                chevron
                onPress={() => p.onRow(r)}
                accessibilityLabel={[r.title, subtitle, shared?.text]
                  .filter(Boolean)
                  .join(", ")}
                testID={`resources-library-row-${r.id}`}
              />
            );
          })
        )}
      </View>
    </ScrollView>
  );
}

/** Share one resource with several clients at once. */
export function ShareResourceSheetPresenter(p: {
  visible: boolean;
  onClose: () => void;
  title: string;
  clients: { id: string; name: string }[];
  query: string;
  onQuery: (q: string) => void;
  picked: readonly string[];
  onToggle: (clientId: string) => void;
  busy: boolean;
  error: string | null;
  onShare: () => void;
}) {
  const t = useT();
  const q = p.query.trim().toLowerCase();
  const shown = p.clients.filter((c) => c.name.toLowerCase().includes(q));
  const n = p.picked.length;
  return (
    <BottomSheet
      visible={p.visible}
      onClose={p.onClose}
      title={t("coachTools:resources.shareTitle", { title: p.title })}
      accent="trainer"
      height="tall"
      testID="share-resource-sheet"
      footer={
        <View paddingHorizontal={20} paddingTop={6}>
          <Btn
            variant="filled"
            tone="trainer"
            size="lg"
            full
            disabled={n === 0 || p.busy}
            onPress={p.onShare}
            testID="share-resource-save"
          >
            {p.busy
              ? t("coachTools:resources.sharing")
              : n === 0
                ? t("coachTools:resources.share")
                : t("coachTools:resources.shareWith", { count: n })}
          </Btn>
        </View>
      }
    >
      <SearchField
        value={p.query}
        onChangeText={p.onQuery}
        placeholder={t("coachTools:resources.searchClients")}
        testID="share-resource-search"
      />
      {p.error ? <Note testID="share-resource-error">{p.error}</Note> : null}
      {p.clients.length === 0 ? (
        <Text
          marginTop={12}
          fontFamily="$body"
          fontSize={13}
          color="$text3"
          testID="share-resource-empty"
        >
          {t("coachTools:resources.noClients")}
        </Text>
      ) : (
        shown.map((c) => {
          const on = p.picked.includes(c.id);
          return (
            <Pressable
              key={c.id}
              onPress={() => p.onToggle(c.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={c.name}
              testID={`share-resource-client-${c.id}`}
            >
              <View
                flexDirection="row"
                alignItems="center"
                gap={12}
                paddingVertical={12}
                borderBottomWidth={1}
                borderBottomColor="$border"
              >
                <Text
                  flex={1}
                  fontFamily="$body"
                  fontWeight="500"
                  fontSize={15}
                  color="$text"
                >
                  {c.name}
                </Text>
                <TickBox checked={on} />
              </View>
            </Pressable>
          );
        })
      )}
    </BottomSheet>
  );
}
