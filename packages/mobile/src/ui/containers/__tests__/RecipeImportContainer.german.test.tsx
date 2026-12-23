import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { setCurrentLanguage } from "@persistence/i18n";
import * as Clipboard from "expo-clipboard";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { RecipeImportContainer } from "../RecipeImportContainer";
import { renderWithTheme, settle } from "../../../../__tests__/test-utils";

jest.mock("expo-router", () => ({
  __esModule: true,
  router: { back: jest.fn(), replace: jest.fn() },
}));
jest.mock("expo-clipboard", () => ({ getStringAsync: jest.fn() }));

afterEach(() => act(() => setCurrentLanguage("en")));

it("a paste error already on screen follows the language", async () => {
  jest.mocked(Clipboard.getStringAsync).mockResolvedValue("");
  const adapters = {
    api: new InMemoryApiAdapter(),
    storage: new InMemoryStorageAdapter(),
  } as unknown as Adapters;
  const screen = renderWithTheme(
    <AdapterProvider adapters={adapters}>
      <RecipeImportContainer />
    </AdapterProvider>,
  );
  fireEvent.press(screen.getByTestId("recipe-import-paste-url"));
  await waitFor(() =>
    expect(
      screen.getByText("Your clipboard is empty. Copy a recipe URL first."),
    ).toBeTruthy(),
  );
  act(() => setCurrentLanguage("de"));
  expect(
    screen.getByText(
      "Deine Zwischenablage ist leer. Kopiere zuerst eine Rezept-URL.",
    ),
  ).toBeTruthy();
  await settle();
});
