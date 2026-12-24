import { Text, View } from "@tamagui/core";

import { BottomSheet, Btn } from "@/ui/components/foundation";
import {
  RESOURCE_TITLE_MAX,
  RESOURCE_URL_MAX,
} from "@/domain/services/coachResources.service";
import type {
  LinkResourceValues,
  ResourceNameValues,
} from "@/ui/forms/resourceForms";
import { FieldInput, FieldLabel, Note } from "@/ui/presenters/coachForms/kit";
import { FieldError } from "./resourceKit";
import { useT } from "@/ui/hooks/useT";

/**
 * The C3.7c "Link" sheet and the name for a picked photo ("Upload"). Pure:
 * the container owns the react-hook-form and passes values, errors and
 * `onChange` (see `shared/form/controlled.ts`).
 */

export function LinkResourceSheetPresenter(p: {
  visible: boolean;
  onClose: () => void;
  values: LinkResourceValues;
  errors: Partial<Record<keyof LinkResourceValues, string>>;
  onChange: (values: LinkResourceValues) => void;
  onSave: () => void;
  busy: boolean;
  offline: boolean;
  error: string | null;
  hint: string;
}) {
  const t = useT();
  return (
    <BottomSheet
      visible={p.visible}
      onClose={p.onClose}
      title={t("coachTools:resources.addALink")}
      accent="trainer"
      testID="link-resource-sheet"
      footer={
        <View paddingHorizontal={20} paddingTop={6}>
          <Btn
            variant="filled"
            tone="trainer"
            size="lg"
            full
            disabled={p.busy}
            onPress={p.onSave}
            testID="link-resource-save"
          >
            {p.busy
              ? t("coachTools:resources.adding")
              : t("coachTools:resources.addLink")}
          </Btn>
        </View>
      }
    >
      {p.offline ? (
        <Note testID="link-resource-offline">
          {t("coachTools:resources.linkOffline")}
        </Note>
      ) : null}
      {p.error ? <Note testID="link-resource-error">{p.error}</Note> : null}
      <FieldLabel>{t("coachTools:programmeEditor.name")}</FieldLabel>
      <FieldInput
        value={p.values.title}
        onChangeText={(title) => p.onChange({ ...p.values, title })}
        accessibilityLabel={t("coachTools:programmeEditor.name")}
        maxLength={RESOURCE_TITLE_MAX}
        testID="link-resource-title"
      />
      <FieldError message={p.errors.title} testID="link-resource-title-error" />
      <FieldLabel>{t("coachTools:resources.type.link")}</FieldLabel>
      <FieldInput
        value={p.values.url}
        onChangeText={(url) => p.onChange({ ...p.values, url })}
        placeholder={t("coachTools:resources.linkPlaceholder")}
        accessibilityLabel={t("coachTools:resources.type.link")}
        maxLength={RESOURCE_URL_MAX}
        testID="link-resource-url"
      />
      <FieldError message={p.errors.url} testID="link-resource-url-error" />
      <Text marginTop={12} fontFamily="$body" fontSize={12} color="$text3">
        {p.hint}
      </Text>
    </BottomSheet>
  );
}

export function NameResourceSheetPresenter(p: {
  visible: boolean;
  onClose: () => void;
  values: ResourceNameValues;
  errors: Partial<Record<keyof ResourceNameValues, string>>;
  onChange: (values: ResourceNameValues) => void;
  onSave: () => void;
  busy: boolean;
  error: string | null;
  hint: string;
}) {
  const t = useT();
  return (
    <BottomSheet
      visible={p.visible}
      onClose={p.onClose}
      title={t("coachTools:resources.nameThisPhoto")}
      accent="trainer"
      testID="name-resource-sheet"
      footer={
        <View paddingHorizontal={20} paddingTop={6}>
          <Btn
            variant="filled"
            tone="trainer"
            size="lg"
            full
            disabled={p.busy}
            onPress={p.onSave}
            testID="name-resource-save"
          >
            {p.busy
              ? t("coachTools:resources.uploading")
              : t("coachTools:resources.upload")}
          </Btn>
        </View>
      }
    >
      {p.error ? <Note testID="name-resource-error">{p.error}</Note> : null}
      <FieldLabel>{t("coachTools:programmeEditor.name")}</FieldLabel>
      <FieldInput
        value={p.values.title}
        onChangeText={(title) => p.onChange({ title })}
        accessibilityLabel={t("coachTools:programmeEditor.name")}
        maxLength={RESOURCE_TITLE_MAX}
        testID="name-resource-title"
      />
      <FieldError message={p.errors.title} testID="name-resource-title-error" />
      <Text marginTop={12} fontFamily="$body" fontSize={12} color="$text3">
        {p.hint}
      </Text>
    </BottomSheet>
  );
}
