import { fireEvent, render } from "@testing-library/react-native";
import { AddExerciseListItem } from "../AddExercisePopover/AddExerciseListItem";

describe("AddExerciseListItem", () => {
  it("shows the cached thumbnail (recycled per exercise), name and primary muscles", () => {
    const onToggle = jest.fn();
    const onInfo = jest.fn();
    const v = render(
      <AddExerciseListItem
        exercise={{
          id: "sq",
          name: "Squat",
          thumbnail_url: "https://cdn.example/sq.jpg",
          primary_muscles: [{ name: "Quads" }, { name: "Glutes" }],
        }}
        isSelected
        onToggle={onToggle}
        onInfo={onInfo}
      />,
    );
    expect(v.getByText("Squat")).toBeTruthy();
    expect(v.getByText("Quads, Glutes")).toBeTruthy();
    // The expo-image mock forwards its props (testID "image").
    expect(v.getByTestId("image").props).toMatchObject({
      source: { uri: "https://cdn.example/sq.jpg" },
      contentFit: "cover",
      cachePolicy: "memory-disk",
      recyclingKey: "sq",
    });
    fireEvent.press(v.getByTestId("exercise-row-sq"));
    fireEvent.press(v.getByTestId("exercise-info-button-sq"));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onInfo).toHaveBeenCalledTimes(1);
  });

  it("a disabled row has a placeholder, no muscles line text and ignores taps", () => {
    const onToggle = jest.fn();
    const v = render(
      <AddExerciseListItem
        exercise={{ id: "x", name: "Mystery", thumbnail_url: null }}
        isSelected={false}
        isDisabled
        onToggle={onToggle}
        onInfo={jest.fn()}
      />,
    );
    expect(v.queryByTestId("image")).toBeNull();
    fireEvent.press(v.getByTestId("exercise-row-x"));
    expect(onToggle).not.toHaveBeenCalled();
  });
});
