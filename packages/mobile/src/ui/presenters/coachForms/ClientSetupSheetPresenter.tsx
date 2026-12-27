import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";

import { BottomSheet, Btn } from "@/ui/components/foundation";
import type {
  ClientTrigger,
  FormTrigger,
  RuleFields,
} from "@/domain/models/coachForms";
import { TRIGGER_LABELS } from "@/domain/services/coachForms.service";
import { FieldLabel, ListRow, OfflineNote, SegRow } from "./kit";
import { RuleFieldsPresenter } from "./RuleFieldsPresenter";
import { useT } from "@/ui/hooks/useT";
import { fitWord } from "@/shared/utils/fitWord";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * C10j — set a form up for one client (from C3.3b "Sent to"): When (once /
 * weekly / daily; a join or end-of-coaching form keeps its cadence), day,
 * time, due, reminders, then Pause · Stop · Save. For this client only.
 */
export type ClientSetupSheetPresenterProps = {
  visible: boolean;
  onClose: () => void;
  firstName: string;
  formTitle: string;
  status: string;
  /** null when the form's cadence can't change for one client. */
  clientTrigger: ClientTrigger | null;
  onClientTrigger: (t: ClientTrigger) => void;
  trigger: FormTrigger;
  rule: RuleFields;
  onRule: (rule: RuleFields) => void;
  paused: boolean;
  canSave: boolean;
  offline: boolean;
  onPause: () => void;
  onStop: () => void;
  onSave: () => void;
};

export function ClientSetupSheetPresenter(p: ClientSetupSheetPresenterProps) {
  const { color, pick } = usePalette();
  const t = useT();
  return (
    <BottomSheet
      visible={p.visible}
      onClose={p.onClose}
      eyebrow={t("coachTools:setup.only", { name: p.firstName })}
      title={p.formTitle}
      accent="trainer"
      height="tall"
      testID="client-setup-sheet"
      footer={
        <View flexDirection="row" gap={8} paddingHorizontal={20} paddingTop={6}>
          <Pressable
            style={{ flex: 1 }}
            onPress={p.onPause}
            accessibilityRole="button"
            testID="client-setup-pause"
          >
            <View
              height={52}
              borderRadius={14}
              borderWidth={1}
              borderColor="$border3"
              alignItems="center"
              justifyContent="center"
            >
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={14}
                color="$text"
                {...fitWord(t("coachTools:setup.pause"))}
              >
                {p.paused
                  ? t("coachTools:setup.resume")
                  : t("coachTools:setup.pause")}
              </Text>
            </View>
          </Pressable>
          <Pressable
            style={{ flex: 1 }}
            onPress={p.onStop}
            accessibilityRole="button"
            testID="client-setup-stop"
          >
            <View
              height={52}
              borderRadius={14}
              borderWidth={1}
              borderColor="$border3"
              alignItems="center"
              justifyContent="center"
            >
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={14}
                color={pick("#FCA5A5", color.$errorText)}
                {...fitWord(t("coachTools:setup.stop"))}
              >
                {t("coachTools:setup.stop")}
              </Text>
            </View>
          </Pressable>
          <View flex={1.4}>
            <Btn
              variant="filled"
              tone="trainer"
              size="lg"
              full
              disabled={!p.canSave}
              onPress={p.onSave}
              testID="client-setup-save"
            >
              {t("coachTools:common.save")}
            </Btn>
          </View>
        </View>
      }
    >
      <Text
        fontFamily="$body"
        fontSize={13}
        color="$text3"
        testID="client-setup-status"
      >
        {p.status}
      </Text>
      {p.offline ? <OfflineNote testID="client-setup-offline" /> : null}
      {p.clientTrigger ? (
        <>
          <FieldLabel>{t("coachTools:send.when")}</FieldLabel>
          <SegRow<ClientTrigger>
            label={t("coachTools:send.when")}
            options={[
              { value: "once", label: TRIGGER_LABELS.once },
              { value: "weekly", label: TRIGGER_LABELS.weekly },
              { value: "daily", label: TRIGGER_LABELS.daily },
            ]}
            value={p.clientTrigger}
            onChange={p.onClientTrigger}
            testID="client-setup-when"
          />
        </>
      ) : null}
      <RuleFieldsPresenter
        trigger={p.trigger}
        rule={p.rule}
        onChange={p.onRule}
        testID="client-setup-rule"
      />
    </BottomSheet>
  );
}

/** "+ Add" on C3.3b "Sent to": pick a form from the library to send. */
export function FormPickerSheetPresenter(p: {
  visible: boolean;
  onClose: () => void;
  firstName: string;
  forms: { id: string; title: string; subtitle: string }[];
  onPick: (formId: string) => void;
  onNewForm: () => void;
}) {
  const t = useT();
  return (
    <BottomSheet
      visible={p.visible}
      onClose={p.onClose}
      title={t("coachTools:checkIns.sendTo", { name: p.firstName })}
      accent="trainer"
      testID="form-picker-sheet"
    >
      {p.forms.length === 0 ? (
        <Text
          fontFamily="$body"
          fontSize={13}
          color="$text3"
          testID="form-picker-empty"
        >
          {t("coachTools:setup.noForms")}
        </Text>
      ) : (
        p.forms.map((f) => (
          <ListRow
            key={f.id}
            title={f.title}
            subtitle={f.subtitle}
            onPress={() => p.onPick(f.id)}
            testID={`form-picker-${f.id}`}
          />
        ))
      )}
      <View marginTop={12}>
        <Btn
          variant="outline"
          tone="trainer"
          full
          onPress={p.onNewForm}
          testID="form-picker-new"
        >
          {t("coachTools:forms.newForm")}
        </Btn>
      </View>
    </BottomSheet>
  );
}
