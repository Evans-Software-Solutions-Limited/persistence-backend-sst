import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";
import type { CoachResource } from "@/domain/models/coachResources";
import type { TrainerClient } from "@/domain/models/trainerClient";
import { setupCoachForms } from "@/ui/containers/__tests__/coachFormsTestKit";
import { leftInEnglish } from "@/ui/presenters/coachForms/__tests__/leftInEnglish";
import {
  ClientResourcesContainer,
  firstNameOf,
  refusalMessage,
} from "../ClientResourcesContainer";
import { NameResourceSheetPresenter } from "@/ui/presenters/coachResources/ResourceFormSheets";
import { holdCall } from "../../../../../__tests__/holdCall";
import { settleDelay } from "../../../../../__tests__/settle";
import { CoachResourcesLibraryContainer } from "../CoachResourcesLibraryContainer";

jest.mock("expo-router", () => ({ useFocusEffect: () => {} }));
const mockRead = jest.fn(async () => ({ size: 10 }));
jest.mock("expo-image-manipulator", () => ({
  SaveFormat: { JPEG: "jpeg" },
  manipulateAsync: async () => ({ uri: "file:///b.jpg", width: 1, height: 1 }),
}));
jest.mock("@/shared/utils/localFile", () => ({
  readLocalFile: () => mockRead(),
}));
jest.mock("@/ui/hooks/imagePicker", () => ({
  chooseImageSource: async () => "library",
  pickImage: async () => ({
    status: "picked",
    asset: { uri: "file:///a.jpg", width: 10, height: 10, fileName: "a.jpg" },
  }),
}));

const PLAN: CoachResource = {
  id: "r1",
  kind: "link",
  title: "Technik",
  url: "https://a.de",
  mediaId: null,
  mime: null,
  bytes: null,
  revision: 1,
  archivedAt: null,
  createdAt: "2026-10-20T09:00:00.000Z",
  updatedAt: "2026-10-20T09:00:00.000Z",
};
const CLIENT = "c-sam";

describe("sharing resources in German", () => {
  let alert: jest.SpyInstance;
  beforeEach(() => {
    alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    setCurrentLanguage("de");
  });
  afterEach(() => {
    act(() => setCurrentLanguage("en"));
    jest.restoreAllMocks();
  });

  async function pressAlert(text: string) {
    const buttons = alert.mock.calls.at(-1)![2] as {
      text: string;
      onPress?: () => unknown;
    }[];
    await act(async () => {
      await buttons.find((b) => b.text === text)!.onPress?.();
    });
  }

  function setupClient(clientName: string | null = "Sam Patel") {
    const h = setupCoachForms();
    h.api.coachResources = [{ ...PLAN }, { ...PLAN, id: "r2", title: "Liste" }];
    h.api.coachClientResources.set(CLIENT, [
      {
        assignmentId: "as-r1",
        clientId: CLIENT,
        resource: PLAN,
        assignedAt: PLAN.createdAt,
        openedAt: null,
      },
    ]);
    const view = h.render(
      <ClientResourcesContainer clientId={CLIENT} clientName={clientName} />,
    );
    return { ...h, view };
  }

  it("explains each refusal, with or without the client's name", () => {
    expect(firstNameOf(null)).toBe("diese Person");
    expect(
      refusalMessage({ kind: "not_your_client", clientIds: [] }, "Sam"),
    ).toBe("Zu deinen aktiven Kunden gehört Sam nicht mehr.");
    expect(refusalMessage({ kind: "not_found" }, "Sam")).toMatch(
      /^Dieses Material wurde gelöscht/,
    );
    expect(refusalMessage({ kind: "offline" }, "Sam")).toMatch(
      /^Du bist offline/,
    );
    expect(
      refusalMessage({ kind: "resources_off", clientIds: [] }, "Sam"),
    ).toContain("Einstellungen für Sam");
  });

  it("shares and removes, and a notice on screen follows the language", async () => {
    const { view } = setupClient();
    fireEvent.press(await view.findByTestId("client-resource-as-r1"));
    expect(alert).toHaveBeenLastCalledWith(
      "Technik entfernen?",
      "Für Sam ist es dann nicht mehr sichtbar. In deiner Bibliothek bleibt es erhalten.",
      expect.anything(),
      expect.anything(),
    );
    await pressAlert("Entfernen");
    expect(view.getByText("Technik für Sam entfernt.")).toBeTruthy();

    fireEvent.press(view.getByTestId("client-resources-add"));
    fireEvent.press(await view.findByTestId("add-resources-row-r2"));
    await act(async () => {
      fireEvent.press(view.getByTestId("add-resources-add"));
    });
    expect(view.getByText("Material (1) für Sam geteilt.")).toBeTruthy();
    expect(leftInEnglish(view.toJSON() as never)).toEqual([]);

    act(() => setCurrentLanguage("en"));
    expect(view.getByText("Shared 1 resource with Sam.")).toBeTruthy();
  });

  it("with no client name, every notice on screen still follows the language", async () => {
    const { view } = setupClient(null);
    const inBoth = (german: string, english: string) => {
      expect(view.getByText(german)).toBeTruthy();
      act(() => setCurrentLanguage("en"));
      expect(view.getByText(english)).toBeTruthy();
      act(() => setCurrentLanguage("de"));
      expect(view.getByText(german)).toBeTruthy();
    };
    const press = (id: string) =>
      act(async () => {
        fireEvent.press(view.getByTestId(id));
      });
    fireEvent.press(await view.findByTestId("client-resource-as-r1"));
    await pressAlert("Entfernen");
    inBoth(
      "Technik für diese Person entfernt.",
      "Removed Technik from your client.",
    );

    await press("client-resources-add");
    fireEvent.press(await view.findByTestId("add-resources-row-r2"));
    await press("add-resources-add");
    inBoth(
      "Material (1) für diese Person geteilt.",
      "Shared 1 resource with your client.",
    );

    await press("client-resources-add");
    await press("add-resources-link");
    fireEvent.changeText(view.getByTestId("link-resource-title"), "A");
    fireEvent.changeText(view.getByTestId("link-resource-url"), "https://a.de");
    await press("link-resource-save");
    await view.findByText("A für diese Person hinzugefügt.");
    inBoth("A für diese Person hinzugefügt.", "Added A for your client.");
  });

  it("an unreadable photo's error follows the language", async () => {
    const { view } = setupClient();
    await view.findByTestId("client-resource-as-r1");
    fireEvent.press(view.getByTestId("client-resources-add"));
    await act(async () => {
      fireEvent.press(view.getByTestId("add-resources-upload"));
    });
    mockRead.mockRejectedValueOnce(new Error("gone"));
    await act(async () => {
      fireEvent.press(view.getByTestId("name-resource-save"));
    });
    expect(
      view.getByText("Dieses Foto konnte nicht gelesen werden."),
    ).toBeTruthy();
    act(() => setCurrentLanguage("en"));
    expect(view.getByText("That photo couldn't be read.")).toBeTruthy();
  });

  it("a refusal in the open sheet follows the language", async () => {
    const { view, api } = setupClient();
    api.resourceFailures.assign.push({ kind: "not_found" });
    await view.findByTestId("client-resource-as-r1");
    fireEvent.press(view.getByTestId("client-resources-add"));
    fireEvent.press(await view.findByTestId("add-resources-row-r2"));
    await act(async () => {
      fireEvent.press(view.getByTestId("add-resources-add"));
    });
    expect(view.getByText(/^Dieses Material wurde gelöscht/)).toBeTruthy();
    act(() => setCurrentLanguage("en"));
    expect(view.getByText(/^That resource was deleted/)).toBeTruthy();
  });

  it("a link that can't be added says so when the server gives no reason", async () => {
    const { view, api } = setupClient();
    api.resourceFailures.create.push({
      kind: "api",
      code: "server",
      status: 500,
      message: "",
    });
    await view.findByTestId("client-resource-as-r1");
    fireEvent.press(view.getByTestId("client-resources-add"));
    fireEvent.press(view.getByTestId("add-resources-link"));
    expect(
      view.getByText("Kommt in deine Bibliothek und wird für Sam geteilt."),
    ).toBeTruthy();
    fireEvent.changeText(view.getByTestId("link-resource-title"), "A");
    fireEvent.changeText(view.getByTestId("link-resource-url"), "https://a.de");
    const save = () =>
      act(async () => {
        fireEvent.press(view.getByTestId("link-resource-save"));
      });
    await save();
    expect(
      view.getByText("Dieser Link konnte nicht hinzugefügt werden."),
    ).toBeTruthy();
    act(() => setCurrentLanguage("en"));
    expect(view.getByText("We couldn't add that link.")).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    await save();
    await waitFor(() =>
      expect(view.getByText("A für Sam hinzugefügt.")).toBeTruthy(),
    );
  });

  it("a photo saved after its sheet was closed is still added", async () => {
    const { view, api } = setupClient();
    await view.findByTestId("client-resource-as-r1");
    fireEvent.press(view.getByTestId("client-resources-add"));
    await act(async () => {
      fireEvent.press(view.getByTestId("add-resources-upload"));
    });
    fireEvent.changeText(view.getByTestId("name-resource-title"), "Foto");
    const held = holdCall(api, "createCoachResource");
    fireEvent.press(view.getByTestId("name-resource-save"));
    await settleDelay(5);
    expect(held.calls).toHaveLength(1);
    act(
      () =>
        void view.UNSAFE_getByType(NameResourceSheetPresenter).props.onClose(),
    );
    await held.release();
    expect(view.getByText("Foto für Sam hinzugefügt.")).toBeTruthy();
  });

  it("the library shares with several clients and deletes", async () => {
    const h = setupCoachForms();
    h.api.coachResources = [{ ...PLAN }];
    h.api.trainerClients = [
      ["c-sam", "Sam Patel"],
      ["c-ana", "Ana Lee"],
    ].map(
      ([id, name]) =>
        ({ id, name, initials: "X", status: "active" }) as TrainerClient,
    );
    const view = h.render(<CoachResourcesLibraryContainer />);
    fireEvent.press(await view.findByTestId("resources-library-row-r1"));
    await pressAlert("Mit Kunden teilen");
    fireEvent.press(await view.findByTestId("share-resource-client-c-sam"));
    fireEvent.press(view.getByTestId("share-resource-client-c-ana"));
    h.api.resourceFailures.assign.push({
      kind: "not_your_client",
      clientIds: ["c-ana"],
    });
    const share = () =>
      act(async () => {
        fireEvent.press(view.getByTestId("share-resource-save"));
      });
    await share();
    expect(
      view.getByText(
        "Zu deinen aktiven Kunden gehört diese Person nicht mehr.",
      ),
    ).toBeTruthy();
    await share();
    expect(view.getByText("Technik mit 2 Kunden geteilt.")).toBeTruthy();
    expect(leftInEnglish(view.toJSON() as never)).toEqual([]);

    fireEvent.press(view.getByTestId("resources-library-row-r1"));
    await pressAlert("Löschen");
    expect(alert).toHaveBeenLastCalledWith(
      "Technik löschen?",
      expect.stringMatching(/^Es wird aus deiner Bibliothek/),
      expect.anything(),
      expect.anything(),
    );
    await pressAlert("Löschen");
    expect(view.getByText("Technik gelöscht.")).toBeTruthy();
    act(() => setCurrentLanguage("en"));
    expect(view.getByText("Deleted Technik.")).toBeTruthy();
  });
});
