import { Text, View } from "@tamagui/core";
import type { ReactNode } from "react";
import { Pressable, ScrollView } from "react-native";

import { ScreenShell } from "@/ui/components/ScreenShell";
import { type IconBasket, IconWifiOff } from "@/ui/components/icons";
import { usePalette } from "@/ui/theme/ColourMode";
import { TogetherToast } from "./TogetherToast";

export type ChoicePagePresenterProps<Id extends string> = {
  title: string;
  choices: readonly { id: Id; name: string; sub?: string }[];
  selected: Id;
  onChoose: (id: Id) => void;
  /** Shown above the choices: what has to wait, and for what. */
  warning: string | null;
  /** A boxed note under the choices. */
  icon?: typeof IconBasket;
  note?: string;
  footer?: string;
  toast: string | null;
  onBack: () => void;
  /** Anything else on the page, under the footer. */
  children?: ReactNode;
  /** Starts every testID on the page. */
  testID: string;
};

/** A setting with one choice (canvas L2–L4): Language, Country and Appearance. */
export function ChoicePagePresenter<Id extends string>({
  title,
  choices,
  selected,
  onChoose,
  warning,
  icon: Icon,
  note,
  footer,
  toast,
  onBack,
  children,
  testID,
}: ChoicePagePresenterProps<Id>) {
  const { color, edge } = usePalette();
  return (
    <ScreenShell
      template="pushed"
      title={title}
      onBack={onBack}
      testID={`${testID}-screen`}
    >
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 12 }}
      >
        {warning ? (
          <Note
            borderColor={edge("ember", 0.35)}
            icon={
              <IconWifiOff
                size={16}
                color={color.$emberText}
                strokeWidth={1.75}
              />
            }
            testID={`${testID}-offline`}
          >
            {warning}
          </Note>
        ) : null}
        <View accessibilityRole="radiogroup">
          {choices.map(({ id, name, sub }, i) => (
            <Pressable
              key={id}
              onPress={() => onChoose(id)}
              accessibilityRole="radio"
              accessibilityState={{ checked: id === selected }}
              accessibilityLabel={sub ? `${name}, ${sub}` : name}
              testID={`${testID}-${id}`}
            >
              <View
                flexDirection="row"
                alignItems="center"
                gap={12}
                paddingVertical={12}
                minHeight={52}
                borderTopWidth={i === 0 ? 0 : 1}
                borderColor="$hairline"
              >
                <View flex={1} gap={2}>
                  <Text
                    fontFamily="$body"
                    fontSize={14}
                    lineHeight={18}
                    fontWeight="600"
                    color="$text"
                  >
                    {name}
                  </Text>
                  {sub ? (
                    <Text
                      fontFamily="$body"
                      fontSize={12}
                      lineHeight={17}
                      color="$text3"
                    >
                      {sub}
                    </Text>
                  ) : null}
                </View>
                <Radio on={id === selected} />
              </View>
            </Pressable>
          ))}
        </View>
        {note && Icon ? (
          <Note
            borderColor="$hairline"
            icon={
              <Icon size={16} color={color.$primaryText} strokeWidth={1.75} />
            }
          >
            {note}
          </Note>
        ) : null}
        {footer ? (
          <Text
            fontFamily="$body"
            fontSize={12}
            lineHeight={17}
            color="$text3"
            testID={`${testID}-footer`}
          >
            {footer}
          </Text>
        ) : null}
        {children}
      </ScrollView>
      <TogetherToast message={toast} borderHex={edge("success", 0.35)} />
    </ScreenShell>
  );
}

function Radio({ on }: { on: boolean }) {
  return (
    <View
      width={22}
      height={22}
      borderRadius={11}
      borderWidth={1.5}
      borderColor={on ? "$primaryLine" : "$controlLine"}
      alignItems="center"
      justifyContent="center"
    >
      {on ? (
        <View
          width={10}
          height={10}
          borderRadius={5}
          backgroundColor="$primaryLine"
        />
      ) : null}
    </View>
  );
}

function Note({
  icon,
  borderColor,
  children,
  testID,
}: {
  icon: ReactNode;
  borderColor: string;
  children: ReactNode;
  testID?: string;
}) {
  return (
    <View
      flexDirection="row"
      alignItems="flex-start"
      gap={10}
      padding={12}
      borderRadius={12}
      borderWidth={1}
      borderColor={borderColor}
      backgroundColor="$surface"
      testID={testID}
    >
      <View marginTop={1}>{icon}</View>
      <Text
        flex={1}
        fontFamily="$body"
        fontSize={12.5}
        lineHeight={18}
        color="$text2"
      >
        {children}
      </Text>
    </View>
  );
}
