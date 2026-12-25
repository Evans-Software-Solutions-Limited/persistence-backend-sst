import type { ComponentProps } from "react";
import { View } from "react-native";

import { DrawerRow } from "@/ui/components/composite";
import { ComingSoon } from "@/ui/components/ComingSoon";
import {
  DateCalendarModal,
  DatePickerField,
} from "@/ui/components/DatePickerField";
import { BottomSheet, TabBar } from "@/ui/components/foundation";
import { IconBell, IconChart, IconHome } from "@/ui/components/icons";
import { Input } from "@/ui/components/Input";
import { Skeleton } from "@/ui/components/Skeleton";
import { Text } from "@/ui/components/Text";
import { ProfileDrawerPresenter } from "@/ui/presenters/ProfileDrawerPresenter";
import { SignOutConfirmDialog } from "@/ui/presenters/SignOutConfirmDialog";
import { TogetherScannerPresenter } from "@/ui/presenters/TogetherScannerPresenter";
import type { Scene } from ".";

const noop = () => undefined;
const page = { padding: 16, gap: 16 } as const;

const tabs = [
  { id: "a", label: "Home", icon: IconHome },
  { id: "b", label: "Train", icon: IconChart, badge: "3" },
  { id: "c", label: "Fuel", icon: IconBell },
  { id: "d", label: "You", icon: IconChart },
];

const menu: ComponentProps<typeof ProfileDrawerPresenter> = {
  visible: true,
  onClose: noop,
  profile: {
    name: "Brad Evans",
    email: "brad@example.com",
    initials: "BE",
    age: 28,
    weightKg: 79.8,
  },
  subscription: { tier: "premium", inTrial: true },
  healthConnected: true,
  mode: "athlete",
  isTrainerEligible: true,
  clientCount: 4,
  onSwitchMode: noop,
  onOpenProfile: noop,
  onOpenHealth: noop,
  onOpenSubscription: noop,
  onOpenNotifications: noop,
  onOpenSettings: noop,
  onOpenLanguage: noop,
  // Only the row this change adds would differ from the base.
  appearance: "dark",
  onDeleteAccount: noop,
  onSignOut: noop,
};
const tall = { height: 1100 } as const;

export const frameScenes: Record<string, Scene> = {
  "tab-bar": {
    render: () => (
      <View style={{ paddingVertical: 40, gap: 40 }}>
        <TabBar tabs={tabs} active="a" onChange={noop} />
        <TabBar tabs={tabs} active="b" mode="coach" onChange={noop} />
      </View>
    ),
  },
  menu: {
    render: () => (
      <View style={tall}>
        <ProfileDrawerPresenter {...menu} />
      </View>
    ),
  },
  "menu-coach": {
    coach: true,
    render: () => (
      <View style={tall}>
        <ProfileDrawerPresenter {...menu} mode="coach" />
      </View>
    ),
  },
  "menu-failed": {
    render: () => (
      <View style={tall}>
        <ProfileDrawerPresenter
          {...menu}
          profile={undefined}
          profileErrored
          onRetryProfile={noop}
        />
      </View>
    ),
  },
  "frame-parts": {
    render: () => (
      <View style={page}>
        <DrawerRow icon={<IconBell size={16} />} title="Alerts" sub="On" />
        <DrawerRow icon={<IconBell size={16} />} title="Coach" tone="trainer" />
        <DrawerRow icon={<IconBell size={16} />} title="Delete" tone="error" />
        <DrawerRow icon={<IconBell size={16} />} title="Loading" loading />
        <Input label="Email" placeholder="you@example.com" helperText="Help" />
        <Input label="Password" value="secret" error="Too short" />
        <Skeleton height={60} />
        <DatePickerField label="Date" value="2026-12-16" onChange={noop} />
        <DatePickerField
          variant="icon"
          label="Date"
          value="2026-12-16"
          onChange={noop}
        />
        <TogetherScannerPresenter camera={null} onCancel={noop} />
        <ComingSoon icon="time" title="Soon" description="Not yet" />
      </View>
    ),
  },
  "calendar-days": {
    render: () => (
      <DateCalendarModal
        visible
        label="Date"
        selectedDate="2026-12-16"
        onSelectDate={noop}
        onClose={noop}
        allowClear
      />
    ),
  },
  "sign-out": {
    render: () => <SignOutConfirmDialog onCancel={noop} onConfirm={noop} />,
  },
  "sheet-accents": {
    render: () => (
      <View style={{ height: 700 }}>
        <BottomSheet
          visible
          onClose={noop}
          eyebrow="Eyebrow"
          title="A sheet"
          accent="trainer"
        >
          <Text>Inside</Text>
        </BottomSheet>
      </View>
    ),
  },
};
