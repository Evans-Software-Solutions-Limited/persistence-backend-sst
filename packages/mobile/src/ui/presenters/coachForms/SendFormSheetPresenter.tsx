import { useState } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";

import { BottomSheet, Btn } from "@/ui/components/foundation";
import { IconCheck, IconChevronD } from "@/ui/components/icons";
import {
  FORM_TRIGGERS,
  type FormAudience,
  type FormTrigger,
  type RuleFields,
} from "@/domain/models/coachForms";
import { TRIGGER_LABELS } from "@/domain/services/coachForms.service";
import {
  EditedElsewhere,
  FieldButton,
  FieldLabel,
  OfflineNote,
  SegRow,
} from "./kit";
import { RuleFieldsPresenter } from "./RuleFieldsPresenter";
import { useT } from "@/ui/hooks/useT";
import { themed, usePalette } from "@/ui/theme/ColourMode";

/**
 * C10h — Send a form: Who (select clients / all clients), When (join · once ·
 * weekly · daily · coaching ends), day, time, due, reminders, then
 * "Send to N clients". Editing a live rule shows the same fields with Save.
 */
export type SendClient = { id: string; name: string; initials: string };

export type SendFormSheetPresenterProps = {
  visible: boolean;
  onClose: () => void;
  formTitle: string;
  editing: boolean;
  audience: FormAudience;
  onAudience: (audience: FormAudience) => void;
  clients: SendClient[];
  selectedIds: string[];
  onToggleClient: (id: string) => void;
  trigger: FormTrigger;
  onTrigger: (trigger: FormTrigger) => void;
  rule: RuleFields;
  onRule: (rule: RuleFields) => void;
  /** Clients it goes to: the chosen ones, or every active client. */
  sendCount: number;
  canSend: boolean;
  onSend: () => void;
  offline: boolean;
  conflict: boolean;
  onDismissConflict: () => void;
};

const useAvatarTints = themed(({ color, pick, wash }) => [
  { bg: wash("accentTrainer", 0.16), fg: color.$accentTrainerBright },
  { bg: wash("info", 0.16), fg: pick("#93C5FD", color.$infoText) },
  { bg: wash("success", 0.14), fg: pick("#6EE7B7", color.$successText) },
  // Light has no pink or yellow: cyan and amber keep the five apart.
  {
    bg: pick("rgba(244,114,182,0.14)", wash("primary", 0.14)),
    fg: pick("#F9A8D4", color.$primaryText),
  },
  {
    bg: pick("rgba(250,204,21,0.12)", wash("warning", 0.12)),
    fg: pick("#FDE047", color.$warningText),
  },
]);

function MiniAvatar(p: { initials: string; index: number; size?: number }) {
  const tints = useAvatarTints();
  const tint = tints[p.index % tints.length]!;
  const size = p.size ?? 28;
  return (
    <View
      width={size}
      height={size}
      borderRadius={9999}
      backgroundColor={tint.bg}
      alignItems="center"
      justifyContent="center"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text
        fontFamily="$body"
        fontWeight="700"
        fontSize={size > 30 ? 12 : 9}
        color={tint.fg}
      >
        {p.initials}
      </Text>
    </View>
  );
}

export function SendFormSheetPresenter(p: SendFormSheetPresenterProps) {
  const { color, pick } = usePalette();
  const t = useT();
  const [picking, setPicking] = useState(false);
  const [choosingWhen, setChoosingWhen] = useState(false);
  const chosen = p.clients.filter((c) => p.selectedIds.includes(c.id));
  const button = p.editing
    ? t("coachTools:common.save")
    : t("coachTools:send.button", { count: p.sendCount });

  return (
    <BottomSheet
      visible={p.visible}
      onClose={p.onClose}
      title={t("coachTools:send.title", { form: p.formTitle })}
      accent="trainer"
      height="tall"
      testID="send-form-sheet"
      footer={
        <View paddingHorizontal={20} paddingTop={6}>
          <Btn
            variant="filled"
            tone="trainer"
            size="lg"
            full
            disabled={!p.canSend}
            onPress={p.onSend}
            testID="send-form-submit"
          >
            {button}
          </Btn>
        </View>
      }
    >
      {p.conflict ? (
        <EditedElsewhere
          onDismiss={p.onDismissConflict}
          testID="send-form-conflict"
        />
      ) : null}
      {p.offline ? <OfflineNote testID="send-form-offline" /> : null}

      <FieldLabel>{t("coachTools:send.who")}</FieldLabel>
      <SegRow
        label={t("coachTools:send.who")}
        options={[
          {
            value: "selected",
            label: t("coachTools:send.selectClients"),
            disabled: p.trigger === "on_join",
          },
          { value: "all_clients", label: t("coachTools:send.allClients") },
        ]}
        value={p.audience}
        onChange={p.onAudience}
        testID="send-form-who"
      />
      {p.trigger === "on_join" ? (
        <Text
          fontFamily="$body"
          fontSize={12.5}
          color="$text3"
          marginTop={6}
          testID="send-form-join-hint"
        >
          {t("coachTools:send.joinHint")}
        </Text>
      ) : null}
      {p.audience === "selected" ? (
        <View marginTop={8}>
          <FieldButton
            onPress={() => setPicking((v) => !v)}
            accessibilityLabel={t("coachTools:send.chosen", {
              number: chosen.length,
            })}
            trailing={<IconChevronD size={16} color={color.$text3} />}
            testID="send-form-choose"
          >
            {chosen.length > 0 ? (
              <View flexDirection="row">
                {chosen.slice(0, 5).map((c, i) => (
                  <View key={c.id} marginLeft={i === 0 ? 0 : -8}>
                    <MiniAvatar initials={c.initials} index={i} />
                  </View>
                ))}
              </View>
            ) : null}
            <Text
              fontFamily="$body"
              fontWeight="500"
              fontSize={14}
              color="$text"
            >
              {chosen.length > 0
                ? t("coachTools:count.clients", { count: chosen.length })
                : t("coachTools:send.choose")}
            </Text>
          </FieldButton>
          {picking ? (
            <View marginTop={6} testID="send-form-client-list">
              {p.clients.length === 0 ? (
                <Text
                  fontFamily="$body"
                  fontSize={12.5}
                  color="$text3"
                  paddingVertical={10}
                >
                  {t("coachTools:send.noClients")}
                </Text>
              ) : (
                p.clients.map((c, i) => {
                  const on = p.selectedIds.includes(c.id);
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => p.onToggleClient(c.id)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={c.name}
                      testID={`send-form-client-${c.id}`}
                    >
                      <View
                        flexDirection="row"
                        alignItems="center"
                        gap={12}
                        paddingVertical={8}
                        borderBottomWidth={1}
                        borderBottomColor="$border"
                      >
                        <MiniAvatar initials={c.initials} index={i} size={32} />
                        <Text
                          flex={1}
                          fontFamily="$body"
                          fontWeight="500"
                          fontSize={14.5}
                          color="$text"
                        >
                          {c.name}
                        </Text>
                        <View
                          width={24}
                          height={24}
                          borderRadius={7}
                          alignItems="center"
                          justifyContent="center"
                          backgroundColor={
                            on ? "$accentTrainer" : "transparent"
                          }
                          outlineStyle="solid"
                          outlineWidth={1}
                          outlineColor={
                            on ? "$accentTrainerEdge" : "transparent"
                          }
                          outlineOffset={-1}
                          borderWidth={on ? 0 : 1.5}
                          borderColor={pick(color.$border3, color.$controlLine)}
                        >
                          {on ? (
                            <IconCheck
                              size={14}
                              color={color.$accentTrainerInk}
                            />
                          ) : null}
                        </View>
                      </View>
                    </Pressable>
                  );
                })
              )}
            </View>
          ) : null}
        </View>
      ) : null}

      <FieldLabel>{t("coachTools:send.when")}</FieldLabel>
      <FieldButton
        onPress={() => setChoosingWhen((v) => !v)}
        accessibilityLabel={t("coachTools:send.whenValue", {
          trigger: TRIGGER_LABELS[p.trigger],
        })}
        trailing={<IconChevronD size={16} color={color.$text3} />}
        testID="send-form-when"
      >
        {TRIGGER_LABELS[p.trigger]}
      </FieldButton>
      {choosingWhen ? (
        <View marginTop={6} testID="send-form-when-options">
          {FORM_TRIGGERS.map((trigger) => {
            const on = trigger === p.trigger;
            return (
              <Pressable
                key={trigger}
                onPress={() => {
                  p.onTrigger(trigger);
                  setChoosingWhen(false);
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                testID={`send-form-when-${trigger}`}
              >
                <View
                  flexDirection="row"
                  alignItems="center"
                  paddingVertical={11}
                  borderBottomWidth={1}
                  borderBottomColor="$border"
                >
                  <Text
                    flex={1}
                    fontFamily="$body"
                    fontWeight={on ? "600" : "500"}
                    fontSize={14.5}
                    color={on ? "$accentTrainerBright" : "$text"}
                  >
                    {TRIGGER_LABELS[trigger]}
                  </Text>
                  {on ? (
                    <IconCheck size={16} color={color.$accentTrainerText} />
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <RuleFieldsPresenter
        trigger={p.trigger}
        rule={p.rule}
        onChange={p.onRule}
        testID="send-form-rule"
      />
    </BottomSheet>
  );
}
