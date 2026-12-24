import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Btn, IconBtn } from "@/ui/components/foundation";
import { IconBack } from "@/ui/components/icons";
import { NEUTRAL_HEX } from "@/ui/components/foundation/tones";
import { color } from "@/ui/theme/tokens";
import type { FoodMacros } from "@/domain/services/foodView.service";
import { MacroRing } from "./fuel/FoodViewPresenter";
import { parseTypedNumber } from "@/shared/utils/typed-number";
import { useT } from "@/ui/hooks/useT";

/**
 * <AiAmountEditorPresenter> — Brad, 15 Dec: what a Snap review row's
 * "120 g ⌄" pill opens. The food's name, a number field (the keyboard opens
 * with the number selected), the unit when the row has more than one (g, or
 * the AI's own "slice" / a food's "serving"), the ½×–2× quick choices of the
 * AI's estimate, and the calorie ring with Carbs / Fat / Protein updating as
 * you type (the N3 food view's ring). Done puts the amount on the row; the
 * back arrow leaves it as it was. Pure: the container holds the typed text.
 */

export type AiAmountChoice = { label: string; value: number; on: boolean };

export type AiAmountEditorProps = {
  name: string;
  text: string;
  onChangeText: (text: string) => void;
  units: readonly { key: string; label: string }[];
  unitKey: string;
  onSelectUnit: (key: string) => void;
  choices: readonly AiAmountChoice[];
  onPickChoice: (value: number) => void;
  /** The row's kcal and macros at the typed amount. */
  macros: FoodMacros;
  /** False while the typed text isn't a number. */
  canDone: boolean;
  onDone: () => void;
  onCancel: () => void;
  testID?: string;
};

const ON_BORDER = "rgba(34,211,238,0.55)";
const ON_BG = "rgba(34,211,238,0.10)";
const CYAN = NEUTRAL_HEX.primary;

function Choice({
  label,
  on,
  onPress,
  accessibilityLabel,
  testID,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={accessibilityLabel ?? label}
      testID={testID}
    >
      <View
        height={36}
        minWidth={48}
        paddingHorizontal={12}
        borderRadius={9999}
        borderWidth={1}
        borderColor={on ? ON_BORDER : "rgba(255,255,255,0.10)"}
        backgroundColor={on ? ON_BG : "$surface"}
        alignItems="center"
        justifyContent="center"
      >
        <Text
          fontFamily="$body"
          fontSize={13}
          fontWeight="600"
          color={on ? CYAN : "$text2"}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

export function AiAmountEditorPresenter({
  name,
  text,
  onChangeText,
  units,
  unitKey,
  onSelectUnit,
  choices,
  onPickChoice,
  macros,
  canDone,
  onDone,
  onCancel,
  testID = "ai-amount",
}: AiAmountEditorProps) {
  const t = useT();
  const unitLabel = units.find((u) => u.key === unitKey)?.label ?? "";
  return (
    <View gap={16} testID={testID}>
      <View flexDirection="row" alignItems="center" gap={10}>
        <IconBtn
          icon={<IconBack size={18} />}
          tone="neutral"
          onPress={onCancel}
          testID={`${testID}-back`}
          accessibilityLabel={t("fuel:ai.amount.back")}
        />
        <Text
          flex={1}
          fontFamily="$body"
          fontWeight="600"
          fontSize={16}
          lineHeight={21}
          color="$text"
          numberOfLines={2}
          testID={`${testID}-name`}
        >
          {name}
        </Text>
      </View>

      <View flexDirection="row" alignItems="center" gap={10}>
        <View
          flex={1}
          height={48}
          paddingHorizontal={14}
          borderRadius={12}
          backgroundColor="$surface2"
          borderWidth={1}
          borderColor={ON_BORDER}
          flexDirection="row"
          alignItems="center"
          gap={8}
        >
          <TextInput
            value={text}
            onChangeText={(typed) => {
              // A second decimal mark is a typo: ignore the keystroke.
              const clean = typed.replace(/[^0-9.,]/g, "");
              if (/\d/.test(clean) && parseTypedNumber(clean) === null) return;
              onChangeText(clean);
            }}
            keyboardType="decimal-pad"
            autoFocus
            selectTextOnFocus
            maxLength={7}
            // The keyboard's done key only closes the keyboard; leaving the
            // editor is the Done button's job (Brad, 15 Dec).
            returnKeyType="done"
            accessibilityLabel={t("fuel:ai.amount.amountOf", {
              name,
              unit: unitLabel,
            })}
            testID={`${testID}-input`}
            style={{
              flex: 1,
              padding: 0,
              color: color.$text,
              fontFamily: "Geist",
              fontWeight: "600",
              fontSize: 20,
            }}
          />
          {units.length === 1 ? (
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={15}
              color="$text2"
              testID={`${testID}-unit`}
            >
              {unitLabel}
            </Text>
          ) : null}
        </View>
        {units.length > 1 ? (
          <View flexDirection="row" gap={6} testID={`${testID}-units`}>
            {units.map((u) => (
              <Choice
                key={u.key}
                label={u.label}
                on={u.key === unitKey}
                onPress={() => onSelectUnit(u.key)}
                accessibilityLabel={t("fuel:ai.amount.inUnit", {
                  unit: u.label,
                })}
                testID={`${testID}-unit-${u.key}`}
              />
            ))}
          </View>
        ) : null}
      </View>

      <View flexDirection="row" gap={8} testID={`${testID}-choices`}>
        {choices.map((c) => (
          <Choice
            key={c.value}
            label={c.label}
            on={c.on}
            onPress={() => onPickChoice(c.value)}
            accessibilityLabel={t("fuel:ai.amount.timesEstimate", {
              multiple: c.label,
            })}
            testID={`${testID}-choice-${c.value}`}
          />
        ))}
      </View>

      <MacroRing macros={macros} testID={testID} />

      <Btn
        variant="filled"
        tone="primary"
        size="lg"
        full
        onPress={onDone}
        disabled={!canDone}
        testID={`${testID}-done`}
      >
        {t("done")}
      </Btn>
    </View>
  );
}
