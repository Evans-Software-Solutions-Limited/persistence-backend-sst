import { setCurrentLanguage } from "@persistence/i18n";
import { act, render } from "@testing-library/react-native";
import { Text } from "react-native";

import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { usePlanSwap, type UsePlanSwap } from "@/ui/hooks/usePlanSwap";

afterEach(() => act(() => setCurrentLanguage("en")));

describe("usePlanSwap in German", () => {
  it("changes the message of a failure already on screen", async () => {
    const api = new InMemoryApiAdapter();
    api.swapPlanMeal = jest.fn(async () => ({
      ok: false as const,
      error: { status: 429 },
    })) as never;
    let latest!: UsePlanSwap;
    function Probe() {
      latest = usePlanSwap();
      return <Text>probe</Text>;
    }
    render(
      <AdapterProvider adapters={{ api } as unknown as Adapters}>
        <Probe />
      </AdapterProvider>,
    );
    await act(() => latest.run({} as never));
    expect(latest.failure?.message).toBe(
      "You've used all of today's swaps — they reset tomorrow.",
    );
    act(() => setCurrentLanguage("de"));
    expect(latest.failure).toMatchObject({
      status: 429,
      message:
        "Du hast für heute alle Tauschmöglichkeiten genutzt – morgen gibt es neue.",
    });
  });
});
