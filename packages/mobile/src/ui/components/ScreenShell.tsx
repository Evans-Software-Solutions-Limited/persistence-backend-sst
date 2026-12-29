import { View } from "@tamagui/core";
import { useState, type ReactNode } from "react";
import { Platform, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTabChrome } from "@/ui/navigation/TabChrome";
import {
  HeaderAvatar,
  HeaderBackButton,
  HeaderBar,
  HeaderIconButton,
  type HeaderTabsProps,
} from "./foundation/HeaderBar";
import { IconBell, IconMessage } from "./icons";
import { useT } from "@/ui/hooks/useT";

/**
 * <ScreenShell> — the one page layout (PER-242): the top safe area, the
 * shared 52pt header, then the page. Three templates:
 *
 * - `tab`: a tab root. Avatar (opens the menu) · title or section tabs ·
 *   the tab's own icons · Messages (coach mode) · bell. The avatar, Messages
 *   and the bell come from {@link useTabChrome}, so a tab only passes what is its own.
 * - `pushed`: a page over the tabs. Back · centred title · one action.
 * - `sheet`: a page presented as a modal. The same row, closed with a cross.
 *
 * Every tab route must render this: `app/__tests__/tab-screen-shell.test.tsx`
 * fails for one that doesn't.
 *
 * The header never scrolls away. Pages keep their own scroll view and keyboard
 * handling inside `children`.
 */

type ShellBase = {
  children?: ReactNode;
  /**
   * Off where something above the page already cleared the status bar.
   * `"card"` is for a route presented as `modal`: an iPhone draws that as a
   * card below the status bar, but full screen when nothing is under it, so
   * the page clears the status bar only when it turns out to reach it.
   */
  topInset?: boolean | "card";
  /** On for a page whose content doesn't clear the home indicator itself. */
  bottomInset?: boolean;
  testID?: string;
  /** testID of the header row. */
  headerTestID?: string;
};

export type TabShellProps = ShellBase & {
  template: "tab";
  /** The tab's own icons, before the bell. */
  actions?: ReactNode;
} & (
    | { title: ReactNode; tabs?: undefined }
    | { title?: undefined; tabs: Omit<HeaderTabsProps, "accent"> }
  );

type PushedHeaderProps = {
  title?: ReactNode;
  /** One action, or nothing. */
  action?: ReactNode;
};

export type PushedShellProps = ShellBase &
  PushedHeaderProps & {
    template: "pushed";
    /** Leave out only on a page with no way back. */
    onBack?: () => void;
    backLabel?: string;
    backDisabled?: boolean;
    backTestID?: string;
  };

export type SheetShellProps = ShellBase &
  PushedHeaderProps & {
    template: "sheet";
    /** The route's presentation is `modal`, not `fullScreenModal`. */
    card?: boolean;
    onClose: () => void;
    closeLabel?: string;
    closeDisabled?: boolean;
    closeTestID?: string;
  };

export type ScreenShellProps =
  | TabShellProps
  | PushedShellProps
  | SheetShellProps;

export function ScreenShell(props: ScreenShellProps) {
  const { children, topInset = true, bottomInset = false, testID } = props;
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  // A page too tall to sit below the status bar is under it.
  const [height, setHeight] = useState(0);
  // iOS draws a card already below the status bar; Android draws every modal
  // full screen. Insets come from the hook, never the native SafeAreaView: that
  // one measured zero inside a full-screen modal (see LoadoutScaffold).
  const isCard = props.template === "sheet" && props.card === true;
  // A modal route with nothing under it (opened by a link) is drawn full
  // screen on an iPhone too, so a card is measured, never assumed.
  const measured =
    Platform.OS === "ios" && (topInset === "card" || (isCard && topInset));
  const clearsStatusBar = measured
    ? height > screen.height - insets.top
    : !!topInset;
  const page = (
    <View flex={1} testID={`screen-shell-${props.template}`}>
      <ShellHeader {...props} />
      <View flex={1} paddingBottom={bottomInset ? insets.bottom : 0}>
        {children}
      </View>
    </View>
  );
  return (
    <View
      flex={1}
      paddingTop={clearsStatusBar ? insets.top : 0}
      onLayout={
        measured
          ? (event) => setHeight(event.nativeEvent.layout.height)
          : undefined
      }
      testID={testID}
    >
      {page}
    </View>
  );
}

function ShellHeader(props: ScreenShellProps) {
  const t = useT();
  switch (props.template) {
    case "tab":
      return <TabShellHeader {...props} />;
    case "pushed":
      return (
        <HeaderBar
          testID={props.headerTestID}
          title={props.title}
          leading={
            props.onBack ? (
              <HeaderBackButton
                onPress={props.onBack}
                label={props.backLabel}
                disabled={props.backDisabled}
                testID={props.backTestID}
              />
            ) : null
          }
          trailing={props.action}
        />
      );
    case "sheet":
      return (
        <HeaderBar
          testID={props.headerTestID}
          title={props.title}
          leading={
            <HeaderBackButton
              kind="close"
              onPress={props.onClose}
              label={props.closeLabel ?? t("close")}
              disabled={props.closeDisabled}
              testID={props.closeTestID}
            />
          }
          trailing={props.action}
        />
      );
  }
}

function TabShellHeader({ title, tabs, actions, headerTestID }: TabShellProps) {
  const t = useT();
  const chrome = useTabChrome();
  const accent = chrome.mode === "coach" ? "trainer" : "primary";
  return (
    <HeaderBar
      variant="tab"
      testID={headerTestID ?? "tab-header"}
      title={title}
      tabs={tabs ? { ...tabs, accent } : undefined}
      leading={
        <HeaderAvatar
          initials={chrome.initials}
          accent={accent}
          onPress={chrome.onOpenMenu}
          testID="header-avatar"
        />
      }
      trailing={
        <>
          {actions}
          {chrome.messages ? (
            <HeaderIconButton
              icon={IconMessage}
              label={
                chrome.messages.unread > 0
                  ? t("messagesUnread", { number: chrome.messages.unread })
                  : t("messages")
              }
              badge={chrome.messages.unread}
              onPress={chrome.messages.onOpen}
              testID="header-messages"
            />
          ) : null}
          <HeaderIconButton
            icon={IconBell}
            label={
              chrome.unread > 0
                ? t("notificationsNew", { number: chrome.unread })
                : t("notifications")
            }
            badge={chrome.unread}
            onPress={chrome.onOpenNotifications}
            testID="header-bell"
          />
        </>
      }
    />
  );
}
