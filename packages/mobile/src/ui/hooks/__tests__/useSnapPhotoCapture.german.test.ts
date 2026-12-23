import { setCurrentLanguage } from "@persistence/i18n";
import { ActionSheetIOS } from "react-native";
import { amountUnits } from "@/ui/hooks/aiDraftAmount";
import { chooseSnapSource } from "@/ui/hooks/useSnapPhotoCapture";

jest.mock("@/lib/nativePermissionQueue", () => ({
  runNativePermissionRequest: (fn: () => Promise<unknown>) => fn(),
}));

afterEach(() => {
  setCurrentLanguage("en");
  jest.restoreAllMocks();
});

it("asks for the photo in German, and the choice still means the same", async () => {
  setCurrentLanguage("de");
  const sheet = jest
    .spyOn(ActionSheetIOS, "showActionSheetWithOptions")
    .mockImplementation((_options, callback) => callback(1));
  await expect(chooseSnapSource()).resolves.toBe("library");
  expect(sheet.mock.calls[0]![0].options).toEqual([
    "Foto aufnehmen",
    "Aus Fotos wählen",
    "Abbrechen",
  ]);
});

it("names a food's own serving in German and leaves the AI's units", () => {
  setCurrentLanguage("de");
  const item = {
    name: "Oats",
    quantity: 2,
    unit: "slice",
    estimatedGrams: 120,
    kcal: 300,
    proteinG: 10,
    carbsG: 50,
    fatG: 5,
    confidence: 1,
    on: true,
  };
  expect(amountUnits(item).map((u) => u.label)).toEqual(["g", "slice"]);
  expect(
    amountUnits({ ...item, foodId: "f", foodServing: 240 }).map((u) => u.label),
  ).toEqual(["g", "Portion"]);
});
