import { ScreenShell } from "@/ui/components/ScreenShell";
import { HeaderTextButton } from "@/ui/components/foundation/HeaderBar";
import { Pressable } from "react-native";
import { KeyboardAwareScroll } from "@/ui/components/foundation/KeyboardAwareScroll";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Text, View } from "@tamagui/core";

import { IconPlus, IconX } from "@/ui/components/icons";
import {
  MAX_OPTIONS,
  MAX_QUESTIONS,
  QUESTION_TYPES,
  type PrefillSource,
  type Question,
  type QuestionType,
} from "@/domain/models/coachForms";
import {
  PREFILL_LABELS,
  QUESTION_TYPE_LABELS,
  optionName,
  prefillSourcesFor,
  questionSubtitle,
} from "@/domain/services/coachForms.service";
import {
  ChoiceChips,
  EditedElsewhere,
  FieldInput,
  FieldLabel,
  LinkButton,
  OfflineNote,
  StatusPill,
  ToggleRow,
} from "./kit";
import { useNumberText } from "@/ui/hooks/useNumberText";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * C10b on iPhone: the same fields as the web editor, one column. The
 * question list; tapping one opens its fields below it (prompt, help, answer
 * type, options / min-max-unit / details if yes, filled for them, required)
 * with move, duplicate and delete. Save sends `expectedRevision`.
 */
export type FormEditorPresenterProps = {
  isNew: boolean;
  title: string;
  onTitle: (v: string) => void;
  description: string;
  onDescription: (v: string) => void;
  /** "12 questions · version 3" for a saved form. */
  meta: string | null;
  questions: Question[];
  openIndex: number | null;
  onOpen: (index: number | null) => void;
  onChangeQuestion: (index: number, q: Question) => void;
  onRetype: (index: number, type: QuestionType) => void;
  onMove: (index: number, dir: -1 | 1) => void;
  onDuplicate: (index: number) => void;
  onDelete: (index: number) => void;
  onAdd: () => void;
  problem: string | null;
  saving: boolean;
  onSave: () => void;
  onBack: () => void;
  offline: boolean;
  conflict: boolean;
  onDismissConflict: () => void;
};

export function FormEditorPresenter(p: FormEditorPresenterProps) {
  const { color } = usePalette();
  const t = useT();
  return (
    <ScreenShell
      template="pushed"
      title={
        p.isNew ? t("coachTools:forms.newForm") : t("coachTools:editor.edit")
      }
      onBack={p.onBack}
      backLabel={t("coachTools:forms.backToForms")}
      backTestID="form-editor-back"
      action={
        <HeaderTextButton
          label={
            p.isNew
              ? t("coachTools:editor.saveNew")
              : t("coachTools:editor.saveChanges")
          }
          tone="trainer"
          onPress={p.onSave}
          disabled={p.saving}
          testID="form-editor-save"
        />
      }
      testID="form-editor"
    >
      <KeyboardAwareScroll
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 160 }}
        keyboardShouldPersistTaps="handled"
      >
        {p.conflict ? (
          <EditedElsewhere
            onDismiss={p.onDismissConflict}
            testID="form-editor-conflict"
          />
        ) : null}
        {p.offline ? <OfflineNote testID="form-editor-offline" /> : null}
        <TextInput
          value={p.title}
          onChangeText={p.onTitle}
          placeholder={t("coachTools:editor.formTitle")}
          placeholderTextColor={color.$placeholder}
          accessibilityLabel={t("coachTools:editor.formTitle")}
          maxLength={120}
          testID="form-editor-title"
          style={{
            marginTop: 8,
            color: color.$text,
            fontFamily: "Geist",
            fontWeight: "800",
            fontSize: 26,
            letterSpacing: -0.6,
          }}
        />
        {p.meta ? (
          <Text
            fontFamily="$body"
            fontSize={13}
            color="$text3"
            testID="form-editor-meta"
          >
            {p.meta}
          </Text>
        ) : null}
        {!p.isNew ? (
          <Text
            fontFamily="$body"
            fontSize={12.5}
            lineHeight={17}
            color="$text3"
            marginTop={8}
          >
            {t("coachTools:editor.appliesNext")}
          </Text>
        ) : null}
        <FieldLabel>{t("coachTools:editor.descriptionLabel")}</FieldLabel>
        <FieldInput
          value={p.description}
          onChangeText={p.onDescription}
          placeholder={t("coachTools:editor.descriptionPlaceholder")}
          accessibilityLabel={t("coachTools:programmeEditor.description")}
          multiline
          maxLength={1000}
          testID="form-editor-description"
        />

        <View marginTop={18}>
          {p.questions.map((q, i) => (
            <QuestionItem key={q.id} index={i} q={q} p={p} />
          ))}
        </View>
        {p.questions.length < MAX_QUESTIONS ? (
          <Pressable
            onPress={p.onAdd}
            accessibilityRole="button"
            accessibilityLabel={t("coachTools:editor.addQuestion")}
            testID="form-editor-add"
          >
            <View
              flexDirection="row"
              alignItems="center"
              gap={8}
              paddingVertical={14}
            >
              <IconPlus size={16} color={color.$accentTrainerText} />
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={14}
                color="$accentTrainerText"
              >
                {t("coachTools:editor.addQuestion")}
              </Text>
            </View>
          </Pressable>
        ) : null}
        {p.problem ? (
          <Text
            fontFamily="$body"
            fontSize={13}
            color="$errorText"
            marginTop={6}
            accessibilityRole="alert"
            testID="form-editor-problem"
          >
            {p.problem}
          </Text>
        ) : null}
        <Text
          fontFamily="$body"
          fontSize={12}
          lineHeight={17}
          color="$text3"
          marginTop={14}
        >
          {t("coachTools:editor.prefillNote")}
        </Text>
      </KeyboardAwareScroll>
    </ScreenShell>
  );
}

function QuestionItem({
  q,
  index,
  p,
}: {
  q: Question;
  index: number;
  p: FormEditorPresenterProps;
}) {
  const { color } = usePalette();
  const t = useT();
  const open = p.openIndex === index;
  const id = `form-editor-q-${index}`;
  const set = (patch: Partial<Question>) =>
    p.onChangeQuestion(index, { ...q, ...patch });
  const sources = prefillSourcesFor(q.type);
  return (
    <View borderBottomWidth={1} borderBottomColor="$border">
      <Pressable
        onPress={() => p.onOpen(open ? null : index)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={t("coachTools:editor.questionLabel", {
          number: index + 1,
          prompt: q.prompt || t("coachTools:editor.newQuestion"),
        })}
        testID={id}
      >
        <View
          flexDirection="row"
          alignItems="center"
          gap={12}
          paddingVertical={11}
        >
          <Text
            fontFamily="$mono"
            fontWeight="600"
            fontSize={13}
            color="$accentTrainerText"
            width={20}
          >
            {index + 1}
          </Text>
          <View flex={1} minWidth={0} gap={2}>
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={15}
              color={q.prompt ? "$text" : "$placeholder"}
              numberOfLines={1}
            >
              {q.prompt || t("coachTools:editor.newQuestion")}
            </Text>
            <Text
              fontFamily="$body"
              fontSize={12.5}
              color="$text3"
              numberOfLines={1}
            >
              {questionSubtitle(q)}
            </Text>
          </View>
          {q.prefill ? (
            <StatusPill
              tone="review"
              text={t("coachTools:editor.filledForThem")}
            />
          ) : null}
        </View>
      </Pressable>
      {open ? (
        <View paddingBottom={14} testID={`${id}-fields`}>
          <FieldLabel top={4}>{t("coachTools:editor.question")}</FieldLabel>
          <FieldInput
            value={q.prompt}
            onChangeText={(prompt) => set({ prompt })}
            placeholder={t("coachTools:editor.promptPlaceholder")}
            accessibilityLabel={t("coachTools:editor.question")}
            maxLength={300}
            testID={`${id}-prompt`}
          />
          <FieldLabel>{t("coachTools:editor.helpLabel")}</FieldLabel>
          <FieldInput
            value={q.help ?? ""}
            onChangeText={(help) => set({ help })}
            placeholder={t("coachTools:editor.helpPlaceholder")}
            accessibilityLabel={t("coachTools:editor.help")}
            maxLength={300}
            testID={`${id}-help`}
          />
          <FieldLabel>{t("coachTools:editor.answerType")}</FieldLabel>
          <ChoiceChips
            label={t("coachTools:editor.answerType")}
            options={QUESTION_TYPES.map((type) => ({
              value: type,
              label: QUESTION_TYPE_LABELS[type],
            }))}
            value={q.type}
            onChange={(type) => p.onRetype(index, type)}
            testID={`${id}-type`}
          />

          {q.type === "single_choice" || q.type === "multiple_choice" ? (
            <View>
              <FieldLabel>{t("coachTools:editor.options")}</FieldLabel>
              {(q.options ?? []).map((o, oi) => (
                <View
                  key={oi}
                  flexDirection="row"
                  alignItems="center"
                  gap={8}
                  marginBottom={6}
                >
                  <View flex={1}>
                    <FieldInput
                      value={o}
                      onChangeText={(v) =>
                        set({
                          options: (q.options ?? []).map((x, xi) =>
                            xi === oi ? v : x,
                          ),
                        })
                      }
                      accessibilityLabel={optionName(oi + 1)}
                      maxLength={100}
                      testID={`${id}-option-${oi}`}
                    />
                  </View>
                  <Pressable
                    onPress={() =>
                      set({
                        options: (q.options ?? []).filter((_, xi) => xi !== oi),
                      })
                    }
                    disabled={(q.options ?? []).length <= 2}
                    accessibilityRole="button"
                    accessibilityLabel={t("coachTools:editor.removeOption", {
                      number: oi + 1,
                    })}
                    testID={`${id}-option-${oi}-remove`}
                    style={{
                      width: 40,
                      height: 40,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <IconX size={16} color={color.$text3} />
                  </Pressable>
                </View>
              ))}
              <LinkButton
                onPress={() =>
                  set({
                    options: [
                      ...(q.options ?? []),
                      optionName((q.options ?? []).length + 1),
                    ],
                  })
                }
                disabled={(q.options ?? []).length >= MAX_OPTIONS}
                testID={`${id}-add-option`}
              >
                {t("coachTools:editor.addOption")}
              </LinkButton>
            </View>
          ) : null}

          {q.type === "number" ? (
            <View flexDirection="row" gap={8}>
              <View flex={1}>
                <FieldLabel>{t("coachTools:editor.lowest")}</FieldLabel>
                <LimitInput
                  value={q.min}
                  onChange={(min) => set({ min })}
                  accessibilityLabel={t("coachTools:editor.lowest")}
                  testID={`${id}-min`}
                />
              </View>
              <View flex={1}>
                <FieldLabel>{t("coachTools:editor.highest")}</FieldLabel>
                <LimitInput
                  value={q.max}
                  onChange={(max) => set({ max })}
                  accessibilityLabel={t("coachTools:editor.highest")}
                  testID={`${id}-max`}
                />
              </View>
              <View flex={1}>
                <FieldLabel>{t("coachTools:rule.unit")}</FieldLabel>
                <FieldInput
                  value={q.unit ?? ""}
                  onChangeText={(unit) => set({ unit })}
                  placeholder={t("coachTools:editor.unitPlaceholder")}
                  accessibilityLabel={t("coachTools:rule.unit")}
                  maxLength={20}
                  testID={`${id}-unit`}
                />
              </View>
            </View>
          ) : null}

          {sources.length > 0 ? (
            <View>
              <FieldLabel>{t("coachTools:editor.filledForThem")}</FieldLabel>
              <ChoiceChips<"none" | PrefillSource>
                label={t("coachTools:editor.filledForThem")}
                options={[
                  { value: "none", label: t("coachTools:answer.no") },
                  ...sources.map((s) => ({
                    value: s,
                    label: PREFILL_LABELS[s],
                  })),
                ]}
                value={q.prefill ?? "none"}
                onChange={(v) => {
                  const next: Question = { ...q };
                  if (v === "none") delete next.prefill;
                  else next.prefill = v;
                  p.onChangeQuestion(index, next);
                }}
                testID={`${id}-prefill`}
              />
            </View>
          ) : null}

          <View marginTop={8}>
            <ToggleRow
              label={t("coachTools:editor.required")}
              detail={t("coachTools:editor.requiredNote")}
              value={q.required}
              onChange={(required) => set({ required })}
              testID={`${id}-required`}
            />
            {q.type === "yes_no" ? (
              <ToggleRow
                label={t("coachTools:editor.askDetails")}
                detail={t("coachTools:editor.askDetailsNote")}
                value={q.detailsIfYes === true}
                onChange={(on) => {
                  const next: Question = { ...q };
                  if (on) next.detailsIfYes = true;
                  else delete next.detailsIfYes;
                  p.onChangeQuestion(index, next);
                }}
                testID={`${id}-details`}
              />
            ) : null}
          </View>

          <View flexDirection="row" flexWrap="wrap" gap={16} marginTop={6}>
            <LinkButton
              onPress={() => p.onMove(index, -1)}
              disabled={index === 0}
              testID={`${id}-up`}
            >
              {t("coachTools:editor.moveUp")}
            </LinkButton>
            <LinkButton
              onPress={() => p.onMove(index, 1)}
              disabled={index === p.questions.length - 1}
              testID={`${id}-down`}
            >
              {t("coachTools:editor.moveDown")}
            </LinkButton>
            <LinkButton
              onPress={() => p.onDuplicate(index)}
              disabled={p.questions.length >= MAX_QUESTIONS}
              testID={`${id}-duplicate`}
            >
              {t("coachTools:editor.duplicate")}
            </LinkButton>
            <Pressable
              onPress={() => p.onDelete(index)}
              accessibilityRole="button"
              testID={`${id}-delete`}
              style={{ minHeight: 40, justifyContent: "center" }}
            >
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={13}
                color="$errorText"
              >
                {t("delete")}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** A number question's lowest or highest answer; blank is no limit. */
function LimitInput(p: {
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  accessibilityLabel: string;
  testID: string;
}) {
  const field = useNumberText(p.value ?? null, (v) =>
    p.onChange(v ?? undefined),
  );
  return (
    <FieldInput
      value={field.text}
      onChangeText={field.onChangeText}
      accessibilityLabel={p.accessibilityLabel}
      keyboardType="numbers-and-punctuation"
      testID={p.testID}
    />
  );
}
