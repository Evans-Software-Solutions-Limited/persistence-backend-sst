import { t } from "@persistence/i18n";
import { ScreenShell } from "@/ui/components/ScreenShell";
import type { TextInputInstance } from "react-native";
import {
  clearFooter,
  KeyboardAwareScroll,
} from "@/ui/components/foundation/KeyboardAwareScroll";
import { KeyboardAvoider } from "@/ui/components/foundation/KeyboardAvoider";
import { useRef } from "react";
import { View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { WhoValues } from "@/ui/forms/clientProfileForms";
import { FieldInput, FieldLabel } from "@/ui/presenters/coachForms/kit";
import { ErrorLine, PrimaryButton, Steps, UpdatedElsewhere } from "./kit";
import { useT } from "@/ui/hooks/useT";

/**
 * C11f — Add client · 1 Who. Only the first name is needed; the rest is
 * optional. In the add flow it shows the steps row and "Next: set up"; when
 * an invited client's details are edited (from C11i) it shows their name
 * and "Save".
 *
 * The keyboard's return key walks the form (Brad, Dec 2026): Next on each
 * one-line field focuses the one below, keeping the keyboard up; the private
 * notes are several lines, so their return key adds a line. The contact is
 * email only (invites go by email), with the email keyboard.
 */
export type WhoStepPresenterProps = {
  mode: "add" | "edit";
  title: string;
  backLabel: string;
  values: WhoValues;
  errors: Partial<Record<keyof WhoValues, string>>;
  conflict: boolean;
  onChange: (values: WhoValues) => void;
  onNext: () => void;
  onBack: () => void;
  onDismissConflict: () => void;
};

const FIELDS: readonly {
  key: keyof WhoValues;
  label: string;
  placeholder: string;
  multiline?: boolean;
  email?: boolean;
  autoComplete?: "email";
  textContentType?: "emailAddress";
}[] = [
  {
    key: "first",
    get label() {
      return t("coach:who.first");
    },
    placeholder: "",
  },
  {
    key: "last",
    get label() {
      return t("coach:who.last");
    },
    placeholder: "",
  },
  {
    key: "contact",
    get label() {
      return t("coach:settings.email");
    },
    placeholder: "",
    email: true,
    autoComplete: "email",
    textContentType: "emailAddress",
  },
  {
    key: "goal",
    get label() {
      return t("coach:who.goal");
    },
    placeholder: "",
  },
  {
    key: "notes",
    get label() {
      return t("coach:who.notes");
    },
    get placeholder() {
      return t("coach:who.notesHint");
    },
    multiline: true,
  },
];

export function WhoStepPresenter(p: WhoStepPresenterProps) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const inputs = useRef<(TextInputInstance | null)[]>([]);
  return (
    <KeyboardAvoider style={{ flex: 1 }}>
      <ScreenShell
        template="pushed"
        title={p.title}
        onBack={p.onBack}
        backLabel={
          p.backLabel === t("back")
            ? t("back")
            : t("coach:plans.backTo", { name: p.backLabel })
        }
        backTestID="who-back"
        testID="who-step"
      >
        <KeyboardAwareScroll
          bottomOffset={clearFooter(68 + Math.max(insets.bottom, 16))}
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingTop: 12,
            paddingBottom: 24,
          }}
          keyboardShouldPersistTaps="handled"
        >
          {p.mode === "add" ? (
            <View marginTop={4} marginBottom={2}>
              <Steps states={["current", "todo", "todo"]} />
            </View>
          ) : null}
          {p.conflict ? (
            <UpdatedElsewhere
              onDismiss={p.onDismissConflict}
              testID="who-conflict"
            />
          ) : null}
          {FIELDS.map((f, i) => (
            <View key={f.key}>
              <FieldLabel>{f.label}</FieldLabel>
              <FieldInput
                inputRef={(el) => {
                  inputs.current[i] = el;
                }}
                value={p.values[f.key]}
                onChangeText={(v) => p.onChange({ ...p.values, [f.key]: v })}
                placeholder={f.placeholder || undefined}
                accessibilityLabel={f.label}
                multiline={f.multiline}
                keyboardType={f.email ? "email-address" : undefined}
                autoCapitalize={f.email ? "none" : undefined}
                autoComplete={f.autoComplete}
                textContentType={f.textContentType}
                {...(f.multiline
                  ? {}
                  : {
                      returnKeyType: "next" as const,
                      blurOnSubmit: false,
                      onSubmitEditing: () => inputs.current[i + 1]?.focus(),
                    })}
                testID={`who-${f.key}`}
              />
              {p.errors[f.key] ? (
                <ErrorLine testID={`who-${f.key}-error`}>
                  {p.errors[f.key]!}
                </ErrorLine>
              ) : null}
            </View>
          ))}
        </KeyboardAwareScroll>
        <View
          paddingHorizontal={20}
          paddingTop={8}
          paddingBottom={Math.max(insets.bottom, 16) + 8}
        >
          <PrimaryButton
            label={
              p.mode === "add" ? t("coach:who.next") : t("coach:schedule.save")
            }
            onPress={p.onNext}
            testID="who-next"
          />
        </View>
      </ScreenShell>
    </KeyboardAvoider>
  );
}
