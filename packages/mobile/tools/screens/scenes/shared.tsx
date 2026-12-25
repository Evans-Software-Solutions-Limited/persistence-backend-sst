import { View } from "react-native";

import {
  Btn,
  Card,
  HeaderTabStrip,
  Segmented,
  SubTabs,
} from "@/ui/components/foundation";
import {
  HeaderAvatar,
  HeaderIconButton,
  HeaderTextButton,
} from "@/ui/components/foundation/HeaderBar";
import { Button } from "@/ui/components/Button";
import { IconBell, IconPlus } from "@/ui/components/icons";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { Text } from "@/ui/components/Text";
import type { Scene } from ".";

const noop = () => undefined;
const TONES = [
  "primary",
  "gold",
  "trainer",
  "ember",
  "success",
  "error",
] as const;
const page = { padding: 16, gap: 12 } as const;
const row = { flexDirection: "row", flexWrap: "wrap", gap: 8 } as const;

const tabs = {
  tabs: [
    { id: "a", label: "Log", badge: { count: 120, label: "120 new" } },
    { id: "b", label: "Plans" },
  ],
  value: "a",
  onChange: noop,
};

export const sharedScenes: Record<string, Scene> = {
  buttons: {
    render: () => (
      <View style={page}>
        {TONES.map((tone) => (
          <View key={tone} style={row}>
            {(["filled", "outline", "ghost", "soft"] as const).map((v) => (
              <Btn
                key={v}
                variant={v}
                tone={tone}
                size="sm"
                icon={<IconPlus size={14} />}
                onPress={noop}
              >
                {v}
              </Btn>
            ))}
          </View>
        ))}
        {(["primary", "secondary", "outline", "ghost", "danger"] as const).map(
          (v) => (
            <Button key={v} label={v} variant={v} onPress={noop} />
          ),
        )}
        <Button label="busy" isLoading onPress={noop} />
        <Button label="busy" variant="ghost" isLoading onPress={noop} />
        <LoadingSpinner />
      </View>
    ),
  },
  cards: {
    render: () => (
      <View style={page}>
        {([0, 1, 2] as const).map((surface) => (
          <Card key={surface} surface={surface}>
            <Text>surface {surface}</Text>
          </Card>
        ))}
        {(["primary", "gold", "trainer"] as const).map((glow) => (
          <Card key={glow} glow={glow}>
            <Text>glow {glow}</Text>
          </Card>
        ))}
        {TONES.map((accent) => (
          <Card key={accent} accent={accent}>
            <Text>accent {accent}</Text>
          </Card>
        ))}
      </View>
    ),
  },
  "header-parts": {
    coach: true,
    render: () => (
      <View style={page}>
        <HeaderTabStrip {...tabs} />
        <HeaderTabStrip {...tabs} accent="trainer" />
        <SubTabs {...tabs} />
        <View style={row}>
          <HeaderAvatar initials="AB" onPress={noop} />
          <HeaderAvatar initials="AB" accent="trainer" onPress={noop} />
          <HeaderIconButton
            icon={IconBell}
            label="x"
            badge={3}
            onPress={noop}
          />
          <HeaderTextButton label="Save" onPress={noop} />
          <HeaderTextButton label="Save" tone="trainer" onPress={noop} />
          <HeaderTextButton label="Skip" tone="quiet" onPress={noop} />
        </View>
        {(["primary", "gold", "trainer", "ember"] as const).map((accent) => (
          <Segmented
            key={accent}
            options={["One", "Two", "Three"]}
            value="Two"
            onChange={noop}
            accent={accent}
            touch={accent === "ember"}
          />
        ))}
      </View>
    ),
  },
};
