import { ScreenShell } from "@/ui/components/ScreenShell";
import type { ReactNode } from "react";
import { Pressable, RefreshControl } from "react-native";
import { KeyboardAwareScroll } from "@/ui/components/foundation/KeyboardAwareScroll";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Text, View } from "@tamagui/core";
import { Globe, QrCode, Radio, ShieldCheck } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Card } from "@/ui/components/foundation";
import { IconSearch, IconWifiOff, iconDefaults } from "@/ui/components/icons";
import { TogetherBtn } from "./TogetherBtn";
import { TogetherAthleteAvatar } from "./TogetherAthleteAvatar";
import { TogetherEyebrow } from "./TogetherEyebrow";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";

export type TogetherJoinRowKind =
  | "partner-nearby"
  | "nearby"
  | "online"
  | "full";
export interface TogetherJoinRow {
  id: string;
  /** Partner name, or the workout name when the nearby host is not a partner. */
  title: string;
  /** The host’s photo, when they are a partner. */
  avatarUrl?: string | null;
  /** "Lower Body B · 3 of 4" */
  subtitle: string;
  kind: TogetherJoinRowKind;
  /** First name used in "Nearby · Kai lets you in"; omitted when unknown. */
  hostName?: string;
}
export type TogetherJoinSearch =
  | "searching"
  | "found"
  | "empty"
  | "failed"
  | "unavailable"
  /** Partners' Online sessions only: Nearby is off, or not chosen yet. */
  | "online";

/** Canvas row 1: Join a session. A Nearby search starts when asked for, stops at 30 s, refreshes on pull-down. */
export function TogetherJoinPresenter(p: {
  code: string;
  onCode(value: string): void;
  onContinue(): void;
  onScan(): void;
  scanner?: ReactNode;
  search: TogetherJoinSearch;
  elapsedSeconds?: number;
  rows: readonly TogetherJoinRow[];
  /** Copy for the failed state; the title is fixed. */
  failure?: string;
  refreshing: boolean;
  onRefresh(): void;
  /** Starts the Nearby search, and with it the phone's permission prompts. Omitted while Nearby is off. */
  onFindNearby?(): void;
  onOpenSettings(): void;
  onSelect(id: string): void;
  busy?: boolean;
  notice?: string;
  onBack(): void;
}) {
  const { color, edge } = usePalette();
  const t = useT();
  const insets = useSafeAreaInsets();
  const searching = p.search === "searching";
  const stat = (icon: ReactNode, text: string, tint?: string) => (
    <View flexDirection="row" alignItems="center" gap={6}>
      {icon}
      <Text
        fontFamily="$body"
        fontSize={12}
        lineHeight={17}
        style={tint ? { color: tint } : undefined}
        color="$text3"
      >
        {text}
      </Text>
    </View>
  );
  const row = (r: TogetherJoinRow, first: boolean) => {
    const full = r.kind === "full";
    const action =
      r.kind === "nearby"
        ? t("together:join.ask")
        : full
          ? undefined
          : t("together:join.action");
    return (
      <View
        key={r.id}
        flexDirection="row"
        alignItems="center"
        gap={12}
        paddingVertical={12}
        borderTopWidth={first ? 0 : 1}
        borderColor="$border"
        opacity={full ? 0.55 : 1}
        testID={`together-join-row-${r.id}`}
      >
        <TogetherAthleteAvatar
          name={r.title}
          avatarUrl={r.avatarUrl}
          size={36}
          tone={r.kind === "online" ? "info" : "neutral"}
        />
        <View flex={1} gap={2}>
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={14}
            color={full ? "$text3" : "$text"}
          >
            {r.title}
          </Text>
          <Text fontFamily="$body" fontSize={12} lineHeight={17} color="$text3">
            {r.subtitle}
          </Text>
          {r.kind === "partner-nearby" &&
            stat(
              <ShieldCheck
                size={16}
                color={color.$successText}
                strokeWidth={1.75}
              />,
              t("together:join.verified"),
              color.$successText,
            )}
          {r.kind === "nearby" &&
            stat(
              <Radio size={16} color={color.$text3} strokeWidth={1.75} />,
              r.hostName
                ? t("together:join.letsYouIn", { name: r.hostName })
                : t("together:join.hostLetsYouIn"),
            )}
          {r.kind === "online" &&
            (p.search !== "online" || !!p.onFindNearby) &&
            stat(
              <Globe size={16} color={color.$text3} strokeWidth={1.75} />,
              t("together:connect.online"),
            )}
        </View>
        {action ? (
          <TogetherBtn
            size="sm"
            variant={r.kind === "nearby" ? "quiet" : "soft"}
            disabled={p.busy}
            accessibilityLabel={`${action} ${r.title}`}
            onPress={() => p.onSelect(r.id)}
          >
            {action}
          </TogetherBtn>
        ) : (
          <Text fontFamily="$body" fontSize={12} lineHeight={17} color="$text3">
            {t("together:join.full")}
          </Text>
        )}
      </View>
    );
  };
  const elapsed = p.elapsedSeconds ?? 0;
  const clock = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;
  return (
    <ScreenShell
      template="pushed"
      title={t("together:join.title")}
      onBack={p.onBack}
      testID="together-join-screen"
    >
      <KeyboardAwareScroll
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 16,
          paddingBottom: insets.bottom + 30,
          gap: 16,
        }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={p.refreshing}
            onRefresh={p.onRefresh}
            tintColor={color.$primaryLine}
            title={t("together:join.release")}
            titleColor={color.$text2}
          />
        }
        testID="together-join-scroll"
      >
        <View gap={6}>
          <Text fontFamily="$body" fontSize={13} lineHeight={19} color="$text2">
            {t("together:join.enter")}
          </Text>
        </View>
        <Card surface={0}>
          <View gap={10}>
            <Text
              fontFamily="$display"
              fontWeight="600"
              fontSize={14}
              lineHeight={18}
              color="$text"
            >
              {t("together:join.code")}
            </Text>
            <TextInput
              value={p.code}
              onChangeText={p.onCode}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={12000}
              accessibilityLabel={t("together:join.code")}
              testID="together-code"
              placeholder={t("together:join.codeExample")}
              placeholderTextColor={color.$placeholder}
              style={{
                height: 48,
                paddingHorizontal: 14,
                color: color.$text,
                backgroundColor: color.$surface3,
                borderWidth: 1,
                borderColor: color.$border2,
                borderRadius: 10,
                fontFamily: "Geist Mono",
                fontSize: 16,
                letterSpacing: 2,
              }}
            />
            <View flexDirection="row" gap={8}>
              <View flex={1}>
                <TogetherBtn
                  size="md"
                  variant="quiet"
                  disabled={!p.code.trim() || p.busy}
                  onPress={p.onContinue}
                >
                  {t("together:continue")}
                </TogetherBtn>
              </View>
              <View flex={1.3}>
                <TogetherBtn
                  size="md"
                  variant="ghost"
                  disabled={p.busy}
                  icon={
                    <QrCode
                      size={16}
                      color={color.$primaryText}
                      strokeWidth={1.75}
                    />
                  }
                  onPress={p.onScan}
                >
                  {t("together:join.scan")}
                </TogetherBtn>
              </View>
            </View>
            {p.scanner}
          </View>
        </Card>
        {!!p.notice && (
          <Text
            fontFamily="$body"
            fontSize={13}
            color="$warningText"
            accessibilityRole="alert"
          >
            {p.notice}
          </Text>
        )}
        <View
          flexDirection="row"
          alignItems="center"
          justifyContent="space-between"
          gap={8}
          minHeight={20}
        >
          <TogetherEyebrow>{t("together:join.list")}</TogetherEyebrow>
          {searching &&
            stat(
              <LoadingSpinner
                size="xs"
                accessibilityLabel={t("together:join.searching")}
              />,
              t("together:join.searchingFor", { time: clock }),
            )}
          {(p.search === "found" ||
            (p.search === "online" && p.rows.length > 0)) && (
            // Canvas: a 44pt tap target that also searches again, so the row grows to 44.
            <Pressable
              onPress={p.onRefresh}
              accessibilityRole="button"
              accessibilityLabel={t("together:join.again")}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Text
                fontFamily="$body"
                fontSize={12}
                lineHeight={17}
                color="$text3"
              >
                {t("together:join.pull")}
              </Text>
            </Pressable>
          )}
        </View>
        {searching && (
          <View gap={8} accessibilityLiveRegion="polite">
            {p.rows.length > 0 ? (
              <Card surface={0} padX={16} padY={4}>
                {p.rows.map((r, i) => row(r, i === 0))}
              </Card>
            ) : (
              <Card surface={0} padX={16} padY={4}>
                {[0, 1].map((i) => (
                  <View
                    key={i}
                    flexDirection="row"
                    alignItems="center"
                    gap={12}
                    paddingVertical={12}
                    borderTopWidth={i ? 1 : 0}
                    borderColor="$border"
                  >
                    <View
                      width={36}
                      height={36}
                      borderRadius={99}
                      backgroundColor="$surface3"
                      opacity={0.6}
                    />
                    <View flex={1} gap={6}>
                      <View
                        height={12}
                        width="55%"
                        borderRadius={6}
                        backgroundColor="$surface3"
                      />
                      <View
                        height={10}
                        width="80%"
                        borderRadius={5}
                        backgroundColor="$surface3"
                        opacity={0.7}
                      />
                    </View>
                  </View>
                ))}
              </Card>
            )}
            <Text
              fontFamily="$body"
              fontSize={12}
              lineHeight={17}
              color="$text3"
            >
              {t("together:join.stops")}
            </Text>
          </View>
        )}
        {(p.search === "found" ||
          (p.search === "online" && p.rows.length > 0)) && (
          <Card surface={0} padX={16} padY={4}>
            {p.rows.map((r, i) => row(r, i === 0))}
          </Card>
        )}
        {p.search === "online" && p.rows.length === 0 && (
          <Card surface={0} testID="together-join-online-empty">
            <View gap={4}>
              <Text
                fontFamily="$display"
                fontWeight="600"
                fontSize={14}
                color="$text"
              >
                {t("together:join.none")}
              </Text>
              <Text
                fontFamily="$body"
                fontSize={12}
                lineHeight={17}
                color="$text3"
              >
                {t("together:join.noneBody")}
              </Text>
            </View>
          </Card>
        )}
        {p.search === "online" && p.onFindNearby && (
          <TogetherBtn
            size="md"
            variant="quiet"
            disabled={p.busy}
            onPress={p.onFindNearby}
          >
            {t("together:join.findOpen")}
          </TogetherBtn>
        )}
        {p.search === "empty" && (
          <Card surface={0} pad={0} padX={20} padY={24}>
            <View alignItems="center" gap={10}>
              <View
                width={48}
                height={48}
                borderRadius={99}
                backgroundColor="$surface3"
                alignItems="center"
                justifyContent="center"
              >
                <IconSearch
                  {...iconDefaults({ size: 20 })}
                  color={color.$text3}
                />
              </View>
              <Text
                fontFamily="$display"
                fontWeight="600"
                fontSize={14}
                color="$text"
              >
                {t("together:join.noNearby")}
              </Text>
              <Text
                fontFamily="$body"
                fontSize={12}
                lineHeight={17}
                color="$text3"
                textAlign="center"
              >
                {t("together:join.noNearbyBody")}
              </Text>
              <TogetherBtn size="md" variant="soft" onPress={p.onRefresh}>
                {t("together:join.again")}
              </TogetherBtn>
            </View>
          </Card>
        )}
        {p.search === "failed" && (
          <View gap={8}>
            <Card surface={0} style={{ borderColor: edge("ember", 0.35) }}>
              <View gap={12}>
                <View flexDirection="row" gap={12} alignItems="flex-start">
                  <View
                    width={36}
                    height={36}
                    borderRadius={99}
                    backgroundColor="$emberDim"
                    alignItems="center"
                    justifyContent="center"
                  >
                    <IconWifiOff
                      size={18}
                      color={color.$emberText}
                      strokeWidth={1.75}
                    />
                  </View>
                  <View flex={1} gap={2}>
                    <Text
                      fontFamily="$display"
                      fontWeight="600"
                      fontSize={14}
                      color="$text"
                    >
                      {t("together:join.cantSearch")}
                    </Text>
                    <Text
                      fontFamily="$body"
                      fontSize={12}
                      lineHeight={17}
                      color="$text2"
                    >
                      {p.failure ?? t("together:radio.join")}
                    </Text>
                  </View>
                </View>
                <View flexDirection="row" gap={8}>
                  <View flex={1}>
                    <TogetherBtn
                      size="md"
                      variant="quiet"
                      onPress={p.onOpenSettings}
                    >
                      {t("together:radio.settings")}
                    </TogetherBtn>
                  </View>
                  <View flex={1}>
                    <TogetherBtn size="md" variant="soft" onPress={p.onRefresh}>
                      {t("tryAgain")}
                    </TogetherBtn>
                  </View>
                </View>
              </View>
            </Card>
            {p.rows.length > 0 && (
              <Card surface={0} padX={16} padY={4}>
                {p.rows.map((r, i) => row(r, i === 0))}
              </Card>
            )}
            <Text
              fontFamily="$body"
              fontSize={12}
              lineHeight={17}
              color="$text3"
            >
              {t("together:join.onlineStill")}
            </Text>
          </View>
        )}
        {p.search === "unavailable" && (
          <View gap={8}>
            {p.rows.length > 0 && (
              <Card surface={0} padX={16} padY={4}>
                {p.rows.map((r, i) => row(r, i === 0))}
              </Card>
            )}
            <Text
              fontFamily="$body"
              fontSize={12}
              lineHeight={17}
              color="$text3"
            >
              {t("together:join.unavailable")}
            </Text>
          </View>
        )}
      </KeyboardAwareScroll>
    </ScreenShell>
  );
}
