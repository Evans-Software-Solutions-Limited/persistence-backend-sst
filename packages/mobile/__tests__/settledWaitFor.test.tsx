import { useEffect, useState } from "react";
import { Text } from "react-native";
import { render, screen, waitFor } from "@testing-library/react-native";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";

const later = <T,>(value: T) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), 0));

/** Both load only once the card is on screen, like a referral code in a card. */
function QueryChild() {
  const { data } = useQuery({
    queryKey: ["child"],
    queryFn: async () => "loaded",
  });
  return <Text testID="query">{data ?? "loading"}</Text>;
}
function EffectChild() {
  const [data, setData] = useState("loading");
  useEffect(() => {
    void later("loaded").then(setData);
  }, []);
  return <Text testID="effect">{data}</Text>;
}
function Card() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    void later(true).then(setShown);
  }, []);
  if (!shown) return null;
  return (
    <>
      <Text testID="card">Card</Text>
      <QueryChild />
      <EffectChild />
    </>
  );
}

// `interval: 1` looks as soon as the card appears, which a busy runner only
// does by chance.
describe("a wait finishes what the thing it waited for started", () => {
  let client: QueryClient;
  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } });
    render(
      <QueryClientProvider client={client}>
        <Card />
      </QueryClientProvider>,
    );
  });
  afterEach(() => client.clear());

  it("waitFor", async () => {
    await waitFor(() => expect(screen.getByTestId("card")).toBeTruthy(), {
      interval: 1,
    });
    expect(screen.getByTestId("query").props.children).toBe("loaded");
    expect(screen.getByTestId("effect").props.children).toBe("loaded");
  });

  it("findBy", async () => {
    await screen.findByTestId("card", undefined, { interval: 1 });
    expect(screen.getByTestId("query").props.children).toBe("loaded");
    expect(screen.getByTestId("effect").props.children).toBe("loaded");
  });

  it("still fails when the thing never appears", async () => {
    await expect(
      waitFor(() => screen.getByTestId("missing"), { timeout: 20 }),
    ).rejects.toThrow("missing");
  });
});
