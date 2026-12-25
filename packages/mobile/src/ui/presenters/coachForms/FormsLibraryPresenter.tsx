import { RefreshControl, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";

import { IconClipboard } from "@/ui/components/icons";
import type {
  LibrarySection,
  LibrarySectionKey,
} from "@/domain/services/coachForms.service";
import { PLogoDrawLoader } from "@/ui/components";
import { CountText, ListRow, OfflineNote, SectionHead } from "./kit";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * C10g — Library → Forms: forms grouped by when they go out, each with its
 * "done/reached" count, then Templates (empty: none are seeded yet).
 */
export type FormsLibraryPresenterProps = {
  sections: LibrarySection[];
  isLoading: boolean;
  isRefreshing: boolean;
  offline: boolean;
  onRefresh: () => void;
  onOpen: (formId: string, scheduleId: string | null) => void;
  onAdd: (section: LibrarySectionKey) => void;
};

export function FormsLibraryPresenter(p: FormsLibraryPresenterProps) {
  const { color } = usePalette();
  const t = useT();
  if (p.isLoading) {
    return (
      <View
        flex={1}
        alignItems="center"
        justifyContent="center"
        testID="forms-library-loader"
      >
        <PLogoDrawLoader />
      </View>
    );
  }
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 140 }}
      refreshControl={
        <RefreshControl refreshing={p.isRefreshing} onRefresh={p.onRefresh} />
      }
      testID="forms-library"
    >
      {p.offline ? <OfflineNote /> : null}
      {p.sections.map((section, i) => (
        <View key={section.key} testID={`forms-section-${section.key}`}>
          <SectionHead
            title={section.title}
            first={i === 0}
            onAdd={section.addable ? () => p.onAdd(section.key) : undefined}
            addLabel={t("coachTools:forms.sections.add", {
              section: section.title,
            })}
            testID={`forms-section-${section.key}-head`}
          />
          {section.rows.length === 0 ? (
            <Text
              fontFamily="$body"
              fontSize={12.5}
              color="$text3"
              paddingVertical={12}
            >
              {t("coachTools:forms.sections.none")}
            </Text>
          ) : (
            section.rows.map((row) => (
              <ListRow
                key={row.key}
                leading={<IconClipboard size={20} color={color.$text3} />}
                title={row.title}
                subtitle={
                  row.conflict
                    ? t("coachTools:common.editedElsewhere")
                    : row.subtitle
                }
                subtitleTone={row.conflict ? "warn" : "muted"}
                right={<CountText text={row.count} muted={row.countMuted} />}
                onPress={() => p.onOpen(row.formId, row.scheduleId)}
                accessibilityLabel={`${row.title}, ${row.subtitle}, ${row.count}`}
                testID={`forms-row-${row.key}`}
              />
            ))
          )}
        </View>
      ))}
      <SectionHead
        title={t("coachTools:forms.templates")}
        testID="forms-section-templates"
      />
      <Text
        fontFamily="$body"
        fontSize={12.5}
        lineHeight={17}
        color="$text3"
        paddingVertical={12}
        testID="forms-templates-empty"
      >
        {t("coachTools:forms.noTemplates")}
      </Text>
    </ScrollView>
  );
}
