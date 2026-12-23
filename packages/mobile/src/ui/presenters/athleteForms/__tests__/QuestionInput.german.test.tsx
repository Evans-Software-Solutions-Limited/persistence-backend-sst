import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent } from "@testing-library/react-native";

import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { QuestionInput } from "../QuestionInput";

afterEach(() => act(() => setCurrentLanguage("en")));

const base = { prompt: "Sore?", required: true };

describe("QuestionInput in German", () => {
  it("changes an open question and still sends the stored values", () => {
    const onChange = jest.fn();
    const s = renderWithTheme(
      <QuestionInput
        question={{ ...base, id: "y", type: "yes_no" }}
        value={{ value: null, details: "" }}
        onChange={onChange}
        onAddPhoto={jest.fn()}
      />,
    );
    expect(s.getByText("Yes")).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    fireEvent.press(s.getByText("Ja"));
    expect(onChange).toHaveBeenCalledWith({ value: true, details: "" });
  });

  it("names each pose and keeps the pose it hands back", () => {
    setCurrentLanguage("de");
    const onAddPhoto = jest.fn();
    const s = renderWithTheme(
      <QuestionInput
        question={{
          ...base,
          id: "p",
          type: "photo",
          prefill: "progress_photos",
        }}
        value={{ uri: null, mediaId: null }}
        onChange={jest.fn()}
        onAddPhoto={onAddPhoto}
      />,
    );
    expect(s.getByText("Rücken")).toBeTruthy();
    fireEvent.press(s.getByLabelText("Foto „Rücken“ hinzufügen"));
    expect(onAddPhoto).toHaveBeenCalledWith("back");
  });
});
