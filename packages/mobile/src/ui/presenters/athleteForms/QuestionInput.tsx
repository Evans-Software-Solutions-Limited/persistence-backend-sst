import { Pressable } from "react-native";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Image } from "expo-image";
import { Text, View } from "@tamagui/core";

import { IconCamera, IconCheck } from "@/ui/components/icons";
import type {
  AnswerValue,
  PhotoAnswer,
  YesNoAnswer,
} from "@/domain/models/athleteForms";
import type { Question } from "@/domain/models/coachForms";
import {
  PROGRESS_PHOTO_POSES,
  type ProgressPhotoPose,
} from "@/domain/models/progressPhotos";
import { useT } from "@/ui/hooks/useT";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";

/**
 * PER-130 (C4f): one question's answer control. Pure: the value comes in,
 * changes go out through `onChange`; the container's react-hook-form owns
 * them. Styles follow the C4f / C10 boards (`.chip`, `.row`, the dashed
 * photo slot), in the app's tokens.
 */

export type QuestionInputProps = {
  question: Question;
  /** What to call each option on screen, in order. The answer is the option. */
  optionLabels?: readonly string[];
  value: AnswerValue;
  onChange(value: AnswerValue): void;
  /** A pose for a progress-photos question (PER-154); none otherwise. */
  onAddPhoto(pose?: ProgressPhotoPose): void;
  testID?: string;
};

const useStyles = themedStyles(({ color }) => ({
  input: {
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: color.$border2,
    backgroundColor: color.$surface,
    color: color.$text,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 16,
    fontFamily: "Geist",
  },
}));

function Choice(p: {
  label: string;
  selected: boolean;
  multi: boolean;
  onPress(): void;
  testID?: string;
}) {
  const { color, edge, pick, wash } = usePalette();
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole={p.multi ? "checkbox" : "radio"}
      accessibilityState={
        p.multi ? { checked: p.selected } : { selected: p.selected }
      }
      accessibilityLabel={p.label}
      testID={p.testID}
    >
      <View
        minHeight={52}
        flexDirection="row"
        alignItems="center"
        gap={12}
        paddingHorizontal={14}
        borderRadius={14}
        borderWidth={1}
        borderColor={
          p.selected
            ? pick(edge("accentTrainer", 0.5), color.$accentTrainerLine)
            : "$border2"
        }
        backgroundColor={p.selected ? wash("accentTrainer", 0.14) : "$surface"}
      >
        <View
          width={20}
          height={20}
          borderRadius={p.multi ? 6 : 9999}
          borderWidth={1.5}
          borderColor={
            p.selected ? "$accentTrainerLine" : pick("$border3", "$controlLine")
          }
          backgroundColor={p.selected ? "$accentTrainer" : "transparent"}
          alignItems="center"
          justifyContent="center"
        >
          {p.selected ? (
            <IconCheck size={13} color={color.$accentTrainerInk} />
          ) : null}
        </View>
        <Text flex={1} fontFamily="$body" fontSize={15} color="$text">
          {p.label}
        </Text>
      </View>
    </Pressable>
  );
}

function Seg(p: {
  label: string;
  selected: boolean;
  onPress(): void;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const { color, edge, pick, wash } = usePalette();
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: p.selected }}
      accessibilityLabel={p.accessibilityLabel ?? p.label}
      style={{ flex: 1 }}
      testID={p.testID}
    >
      <View
        height={52}
        borderRadius={14}
        borderWidth={1}
        borderColor={
          p.selected
            ? pick(edge("accentTrainer", 0.5), color.$accentTrainerLine)
            : "$border2"
        }
        backgroundColor={p.selected ? wash("accentTrainer", 0.14) : "$surface"}
        alignItems="center"
        justifyContent="center"
      >
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={16}
          color={p.selected ? "$text" : "$text2"}
        >
          {p.label}
        </Text>
      </View>
    </Pressable>
  );
}

function PhotoSlot(p: { value: PhotoAnswer; onAdd(): void; testID?: string }) {
  const t = useT();
  const { color, edge } = usePalette();
  if (p.value.uri) {
    return (
      <View flexDirection="row" alignItems="flex-end" gap={12}>
        <Image
          source={{ uri: p.value.uri }}
          style={{ width: 108, height: 150, borderRadius: 12 }}
          contentFit="cover"
          accessibilityLabel={t("train:forms.input.yourPhoto")}
          testID={p.testID ? `${p.testID}-image` : undefined}
        />
        <Pressable
          onPress={p.onAdd}
          accessibilityRole="button"
          accessibilityLabel={t("train:forms.input.retakePhoto")}
          hitSlop={10}
          testID={p.testID ? `${p.testID}-retake` : undefined}
        >
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={13}
            color="$accentTrainerText"
          >
            {t("train:forms.input.retake")}
          </Text>
        </Pressable>
      </View>
    );
  }
  return (
    <Pressable
      onPress={p.onAdd}
      accessibilityRole="button"
      accessibilityLabel={t("train:forms.input.addPhoto")}
      testID={p.testID ? `${p.testID}-add` : undefined}
    >
      <View
        width={108}
        height={150}
        borderRadius={12}
        borderWidth={1.5}
        borderStyle="dashed"
        borderColor={edge("accentTrainer", 0.6)}
        alignItems="center"
        justifyContent="center"
        gap={6}
      >
        <IconCamera size={20} color={color.$accentTrainerBright} />
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={12}
          color="$accentTrainerBright"
        >
          {t("train:forms.input.addPhoto")}
        </Text>
      </View>
    </Pressable>
  );
}

const POSE_KEYS = {
  front: {
    name: "train:photos.pose.front",
    word: "train:photos.poseInline.front",
  },
  side: {
    name: "train:photos.pose.side",
    word: "train:photos.poseInline.side",
  },
  back: {
    name: "train:photos.pose.back",
    word: "train:photos.poseInline.back",
  },
} as const satisfies Record<ProgressPhotoPose, unknown>;

/**
 * PER-154 — C4f "Progress photos": front, side and back slots, each "Front ✓"
 * once taken. Tapping one takes (or retakes) that pose.
 */
function ProgressSlots(p: {
  value: PhotoAnswer;
  onAdd(pose: ProgressPhotoPose): void;
  testID?: string;
}) {
  const t = useT();
  const { color, edge } = usePalette();
  return (
    <View flexDirection="row" gap={10} testID={p.testID}>
      {PROGRESS_PHOTO_POSES.map((pose) => {
        const photo = p.value.poses?.[pose] ?? null;
        const name = t(POSE_KEYS[pose].name);
        const inline = t(POSE_KEYS[pose].word);
        const label = photo ? `${name} ✓` : name;
        return (
          <Pressable
            key={pose}
            onPress={() => p.onAdd(pose)}
            accessibilityRole="button"
            accessibilityLabel={
              photo
                ? t("train:forms.input.retakePose", { pose: inline })
                : t("train:forms.input.addPose", { pose: inline })
            }
            style={{ flex: 1 }}
            testID={p.testID ? `${p.testID}-${pose}` : undefined}
          >
            <View gap={6}>
              {photo ? (
                <Image
                  source={{ uri: photo.uri }}
                  style={{ width: "100%", aspectRatio: 0.72, borderRadius: 12 }}
                  contentFit="cover"
                  accessibilityLabel={t("train:forms.input.yourPose", {
                    pose: inline,
                  })}
                />
              ) : (
                <View
                  width="100%"
                  aspectRatio={0.72}
                  borderRadius={12}
                  borderWidth={1.5}
                  borderStyle="dashed"
                  borderColor={edge("accentTrainer", 0.6)}
                  alignItems="center"
                  justifyContent="center"
                >
                  <IconCamera size={20} color={color.$accentTrainerBright} />
                </View>
              )}
              <Text
                textAlign="center"
                fontFamily="$body"
                fontWeight="600"
                fontSize={12}
                color={photo ? "$text" : "$accentTrainerBright"}
              >
                {label}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export function QuestionInput(p: QuestionInputProps) {
  const t = useT();
  const styles = useStyles();
  const { color } = usePalette();
  const q = p.question;
  const id = p.testID ?? "question";
  switch (q.type) {
    case "short_text":
    case "long_text":
      return (
        <TextInput
          value={typeof p.value === "string" ? p.value : ""}
          onChangeText={(text) => p.onChange(text)}
          multiline={q.type === "long_text"}
          placeholder={t("train:forms.input.yourAnswer")}
          placeholderTextColor={color.$placeholder}
          accessibilityLabel={q.prompt}
          style={[
            styles.input,
            q.type === "long_text"
              ? { minHeight: 140, textAlignVertical: "top" }
              : null,
          ]}
          testID={`${id}-text`}
        />
      );
    case "number":
      return (
        <View flexDirection="row" alignItems="center" gap={10}>
          <TextInput
            value={typeof p.value === "string" ? p.value : ""}
            onChangeText={(text) => p.onChange(text)}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={color.$placeholder}
            accessibilityLabel={q.unit ? `${q.prompt} (${q.unit})` : q.prompt}
            style={[styles.input, { flex: 1, fontFamily: "Geist Mono" }]}
            testID={`${id}-number`}
          />
          {q.unit ? (
            <Text fontFamily="$mono" fontSize={15} color="$text3">
              {q.unit}
            </Text>
          ) : null}
        </View>
      );
    case "scale":
      return (
        <View
          flexDirection="row"
          gap={8}
          accessibilityRole="radiogroup"
          testID={`${id}-scale`}
        >
          {[1, 2, 3, 4, 5].map((n) => (
            <Seg
              key={n}
              label={String(n)}
              selected={p.value === n}
              onPress={() => p.onChange(n)}
              accessibilityLabel={t("train:forms.input.scale", { number: n })}
              testID={`${id}-scale-${n}`}
            />
          ))}
        </View>
      );
    case "single_choice":
    case "multiple_choice": {
      const multi = q.type === "multiple_choice";
      const picked = multi
        ? Array.isArray(p.value)
          ? p.value
          : []
        : typeof p.value === "string"
          ? [p.value]
          : [];
      return (
        <View gap={8} testID={`${id}-choices`}>
          {(q.options ?? []).map((o, i) => (
            <Choice
              key={o}
              label={p.optionLabels?.[i] ?? o}
              multi={multi}
              selected={picked.includes(o)}
              onPress={() => {
                if (!multi) return p.onChange(picked.includes(o) ? null : o);
                p.onChange(
                  picked.includes(o)
                    ? picked.filter((x) => x !== o)
                    : [...picked, o],
                );
              }}
              testID={`${id}-choice-${i}`}
            />
          ))}
        </View>
      );
    }
    case "yes_no": {
      const v: YesNoAnswer =
        typeof p.value === "object" && p.value !== null && "details" in p.value
          ? p.value
          : { value: null, details: "" };
      return (
        <View gap={12}>
          <View flexDirection="row" gap={8} accessibilityRole="radiogroup">
            <Seg
              label={t("train:forms.yes")}
              selected={v.value === true}
              onPress={() => p.onChange({ ...v, value: true })}
              testID={`${id}-yes`}
            />
            <Seg
              label={t("train:forms.no")}
              selected={v.value === false}
              onPress={() => p.onChange({ ...v, value: false })}
              testID={`${id}-no`}
            />
          </View>
          {q.detailsIfYes && v.value === true ? (
            <TextInput
              value={v.details}
              onChangeText={(text) => p.onChange({ ...v, details: text })}
              multiline
              placeholder={t("train:forms.input.tellMore")}
              placeholderTextColor={color.$placeholder}
              accessibilityLabel={t("train:forms.input.details")}
              style={[
                styles.input,
                { minHeight: 100, textAlignVertical: "top" },
              ]}
              testID={`${id}-details`}
            />
          ) : null}
        </View>
      );
    }
    case "photo": {
      const v: PhotoAnswer =
        typeof p.value === "object" && p.value !== null && "uri" in p.value
          ? p.value
          : { uri: null, mediaId: null };
      if (q.prefill === "progress_photos") {
        return (
          <ProgressSlots
            value={v}
            onAdd={(pose) => p.onAddPhoto(pose)}
            testID={`${id}-poses`}
          />
        );
      }
      return (
        <PhotoSlot
          value={v}
          onAdd={() => p.onAddPhoto()}
          testID={`${id}-photo`}
        />
      );
    }
  }
}
