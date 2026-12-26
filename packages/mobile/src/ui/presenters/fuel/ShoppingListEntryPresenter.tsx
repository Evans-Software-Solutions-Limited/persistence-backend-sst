import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { IconBasket, IconChevronR } from "@/ui/components/icons";
import { t } from "@persistence/i18n";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <ShoppingListEntryPresenter> — the always-there way into the shopping list
 * from Fuel's meals (Brad, staging review 13 Dec: "no way to … access the
 * shopping list from the meal section"). One row: a basket, "Shopping list",
 * what's on it (or how to fill it when it's empty), and how many items are
 * left to buy.
 *
 * Pure: the container reads the cached list and owns the navigation.
 */

export type ShoppingListEntryVM = {
  /** Plans on the list. */
  plans: number;
  /** Items across those plans. */
  items: number;
  /** Items ticked off. */
  done: number;
};

/** The row's second line. */
export function shoppingEntrySub(vm: ShoppingListEntryVM): string {
  if (vm.plans === 0) {
    return t("fuel:shopping.entry.empty");
  }
  const plans = t("fuel:shopping.entry.plans", { count: vm.plans });
  if (vm.items === 0) return t("fuel:shopping.entry.nothing", { plans });
  if (vm.done >= vm.items)
    return t("fuel:shopping.entry.allTicked", { plans, count: vm.items });
  return t("fuel:shopping.entry.someTicked", {
    plans,
    done: vm.done,
    count: vm.items,
  });
}

/** The count on the right: items left to buy, or nothing. */
export function shoppingEntryBadge(vm: ShoppingListEntryVM): string | null {
  const left = vm.items - vm.done;
  return vm.plans > 0 && left > 0 ? String(left) : null;
}

export type ShoppingListEntryProps = {
  entry: ShoppingListEntryVM;
  onPress: () => void;
  testID?: string;
};

export function ShoppingListEntryPresenter({
  entry,
  onPress,
  testID = "shopping-entry",
}: ShoppingListEntryProps) {
  const { color, line, pick, wash } = usePalette();
  // Re-renders on a language change; the text above reads it when called.
  const t = useT();
  const sub = shoppingEntrySub(entry);
  const badge = shoppingEntryBadge(entry);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("fuel:shopping.entry.label", { sub })}
      testID={testID}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        minHeight={60}
        paddingHorizontal={14}
        paddingVertical={10}
        borderRadius={16}
        borderWidth={1}
        borderColor="$hairline"
        backgroundColor={pick(line(0.04), color.$cardRaised)}
      >
        <View
          width={36}
          height={36}
          borderRadius={9999}
          backgroundColor={wash("success", 0.12)}
          alignItems="center"
          justifyContent="center"
        >
          <IconBasket size={18} color={color.$successText} strokeWidth={1.75} />
        </View>
        <View flex={1} gap={2}>
          <Text fontFamily="$body" fontSize={15} fontWeight="600" color="$text">
            {t("fuel:shopping.title")}
          </Text>
          <Text
            fontFamily="$body"
            fontSize={12.5}
            lineHeight={17}
            color="$text3"
            testID={`${testID}-sub`}
          >
            {sub}
          </Text>
        </View>
        {badge ? (
          <View
            minWidth={26}
            height={26}
            paddingHorizontal={8}
            borderRadius={9999}
            backgroundColor="$success"
            outlineWidth={1}
            outlineStyle="solid"
            outlineOffset={-1}
            outlineColor="$successEdge"
            alignItems="center"
            justifyContent="center"
            testID={`${testID}-count`}
          >
            <Text
              fontFamily="$mono"
              fontSize={12}
              fontWeight="700"
              color={pick("#04261A", color.$ink)}
            >
              {badge}
            </Text>
          </View>
        ) : null}
        <IconChevronR size={16} color={color.$text3} />
      </View>
    </Pressable>
  );
}
