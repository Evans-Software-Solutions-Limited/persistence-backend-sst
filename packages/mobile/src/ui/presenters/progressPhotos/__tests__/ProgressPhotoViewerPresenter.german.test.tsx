import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent } from "@testing-library/react-native";

import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { ProgressPhotoViewerPresenter } from "../ProgressPhotoViewerPresenter";

afterEach(() => act(() => setCurrentLanguage("en")));

describe("ProgressPhotoViewerPresenter in German", () => {
  it("translates what's shown and keeps the pose and testIDs", () => {
    const onSelectPose = jest.fn();
    const s = renderWithTheme(
      <ProgressPhotoViewerPresenter
        photo={null}
        pose="Front"
        dateLabel="25. Okt. 2026"
        takenOn="2026-10-25"
        maxDate="2026-12-15"
        data={[{ value: "82,4 kg", label: "Weight" }]}
        accessibilityLabel="x"
        open
        dates={[]}
        onClose={jest.fn()}
        onToggle={jest.fn()}
        onSelectPose={onSelectPose}
        onSelectDate={jest.fn()}
        onAdd={jest.fn()}
        onChangeDate={jest.fn()}
        onDelete={jest.fn()}
      />,
    );
    act(() => setCurrentLanguage("de"));
    expect(s.getByText("Vorne · 25. Okt. 2026")).toBeTruthy();
    expect(s.getByText("Gewicht")).toBeTruthy();
    expect(s.getByTestId("photo-viewer-data-Weight")).toBeTruthy();
    fireEvent.press(s.getByText("Seite"));
    expect(onSelectPose).toHaveBeenCalledWith("Side");
  });
});
