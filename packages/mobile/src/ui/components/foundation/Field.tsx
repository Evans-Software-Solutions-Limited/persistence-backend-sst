import { Text, View } from "@tamagui/core";
import type { ReactNode } from "react";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <Field> — labeled form-field wrapper.
 * Ports ~/Downloads/handoff/design-source/screens/workout-creator.jsx `Field`.
 *
 * Renders an eyebrow label (uppercase, `$text3`, letterspaced — mirrors the
 * app's `.p-eyebrow` convention, e.g. `HeaderBar`'s eyebrow) with an optional
 * ember ` *` (required) or muted ` · optional` suffix, then `children`.
 */

export type FieldProps = {
  label: string;
  required?: boolean;
  optional?: boolean;
  children: ReactNode;
};

export function Field({
  label,
  required = false,
  optional = false,
  children,
}: FieldProps) {
  const t = useT();
  const { pick } = usePalette();
  return (
    <View gap={7}>
      <Text
        fontFamily="$display"
        fontSize={10.5}
        fontWeight="600"
        letterSpacing={1.7}
        textTransform="uppercase"
        color="$text3"
      >
        {label}
        {required ? (
          <Text
            fontFamily="$display"
            fontWeight="600"
            color="$emberText"
            textTransform="none"
          >
            {" "}
            *
          </Text>
        ) : null}
        {optional ? (
          <Text
            fontFamily="$display"
            fontWeight="500"
            fontSize={10}
            letterSpacing={0}
            textTransform="none"
            // Words, so light needs them readable.
            color={pick("$text5", "$text3")}
          >
            {" "}
            {t("optionalSuffix")}
          </Text>
        ) : null}
      </Text>
      {children}
    </View>
  );
}
