import { t } from "@persistence/i18n";
import { useCallback, useEffect, useRef } from "react";
import { Pressable, ScrollView, type ScrollViewInstance } from "react-native";
import { Text, View } from "@tamagui/core";
import { useLanguage } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * PER-129 — the C3 client tab strip (canvas C3.3b/C10j): 36pt tabs, a violet
 * underline on the open one, scrolling sideways.
 */
export const CLIENT_TABS = [
  "overview",
  "training",
  "nutrition",
  "check-ins",
  "photos",
  "body",
  "habits",
  "messages",
  "resources",
  "notes",
  "settings",
] as const;
export type ClientTab = (typeof CLIENT_TABS)[number];

export const CLIENT_TAB_LABELS: Record<ClientTab, string> = {
  get overview() {
    return t("coachTools:tabs.overview");
  },
  get training() {
    return t("coachTools:tabs.training");
  },
  get nutrition() {
    return t("coachTools:tabs.nutrition");
  },
  get "check-ins"() {
    return t("coachTools:tabs.checkIns");
  },
  get photos() {
    return t("coachTools:tabs.photos");
  },
  get body() {
    return t("coachTools:tabs.body");
  },
  get habits() {
    return t("coachTools:tabs.habits");
  },
  get messages() {
    return t("messages");
  },
  get resources() {
    return t("coachTools:tabs.resources");
  },
  get notes() {
    return t("coachTools:tabs.notes");
  },
  get settings() {
    return t("coachTools:tabs.settings");
  },
};

export function isClientTab(v: unknown): v is ClientTab {
  return (
    typeof v === "string" && (CLIENT_TABS as readonly string[]).includes(v)
  );
}

/**
 * PER-189: the strip under the full header (C3b, Overview) sits 12pt down
 * with 6pt between tabs; under the compact header (C3.1b–C3.9b) it sits
 * 10pt down with 2pt between tabs. A tab with a count shows it after its
 * label ("Check-ins 1"), and the open tab is scrolled into view (C3.5d
 * opens with Body, Habits and Messages showing).
 */
export function ClientTabStrip(p: {
  active: ClientTab;
  onChange: (tab: ClientTab) => void;
  /** Counts after a tab's label; 0 or absent shows none. */
  counts?: Partial<Record<ClientTab, number>>;
  /** The strip under the compact header (every tab but Overview). */
  compact?: boolean;
}) {
  const { color } = usePalette();
  useLanguage();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const tabs = useRef<Partial<Record<ClientTab, { x: number; w: number }>>>({});
  const view = useRef({ width: 0, offset: 0 });
  const { active } = p;
  // Scrolls only when the open tab is (partly) out of view, keeping a
  // little of its neighbour showing so the strip reads as one.
  const reveal = useCallback(() => {
    const tab = tabs.current[active];
    const { width, offset } = view.current;
    if (!tab || width <= 0) return;
    let to: number | null = null;
    if (tab.x < offset) to = Math.max(0, tab.x - 24);
    else if (tab.x + tab.w > offset + width) to = tab.x + tab.w - width + 24;
    if (to == null) return;
    view.current.offset = to;
    scrollRef.current?.scrollTo({ x: to, animated: false });
  }, [active]);
  useEffect(reveal, [reveal]);
  return (
    <View
      paddingHorizontal={20}
      marginTop={p.compact ? 10 : 12}
      testID="client-tabs"
    >
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        onLayout={(e) => {
          view.current.width = e.nativeEvent.layout.width;
          reveal();
        }}
        onScroll={(e) => {
          view.current.offset = e.nativeEvent.contentOffset.x;
        }}
        scrollEventThrottle={32}
        contentContainerStyle={{
          gap: p.compact ? 2 : 6,
          borderBottomWidth: 1,
          borderBottomColor: color.$hairline,
          flexGrow: 1,
        }}
        accessibilityRole="tablist"
      >
        {CLIENT_TABS.map((tab) => {
          const on = tab === active;
          const count = p.counts?.[tab] ?? 0;
          return (
            <Pressable
              key={tab}
              onPress={() => p.onChange(tab)}
              onLayout={(e) => {
                const { x, width } = e.nativeEvent.layout;
                tabs.current[tab] = { x, w: width };
                if (tab === active) reveal();
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={
                count > 0
                  ? t("coachTools:tabs.toReview", {
                      tab: CLIENT_TAB_LABELS[tab],
                      number: count,
                    })
                  : undefined
              }
              testID={`client-tab-${tab}`}
            >
              <View
                height={36}
                paddingHorizontal={8}
                flexDirection="row"
                alignItems="center"
                gap={4}
                borderBottomWidth={2}
                borderBottomColor={on ? "$accentTrainerLine" : "transparent"}
              >
                <Text
                  fontFamily="$body"
                  fontWeight="600"
                  fontSize={13}
                  color={on ? "$text" : "$text3"}
                >
                  {CLIENT_TAB_LABELS[tab]}
                </Text>
                {count > 0 ? (
                  <Text
                    fontFamily="$mono"
                    fontWeight="600"
                    fontSize={11}
                    color="$accentTrainerBright"
                    testID={`client-tab-${tab}-count`}
                  >
                    {String(count)}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
