import { act, fireEvent } from "@testing-library/react-native";
import React from "react";
import { Modal, Platform } from "react-native";
import { EndConfirmDialogPresenter } from "../EndConfirmDialogPresenter";
import { renderWithTheme } from "../../../../__tests__/test-utils";

describe("EndConfirmDialogPresenter", () => {
  it("renders the title + elapsed-bearing body", () => {
    const { getByText } = renderWithTheme(
      <EndConfirmDialogPresenter
        elapsed="12:30"
        onKeepGoing={jest.fn()}
        onEnd={jest.fn()}
      />,
    );
    expect(getByText("End workout?")).toBeTruthy();
    expect(
      getByText(
        "Your progress so far (12:30) won't be saved as a completed workout.",
      ),
    ).toBeTruthy();
  });

  it("'Keep going' fires onKeepGoing", () => {
    const onKeepGoing = jest.fn();
    const onEnd = jest.fn();
    const { getByTestId } = renderWithTheme(
      <EndConfirmDialogPresenter
        elapsed="0:30"
        onKeepGoing={onKeepGoing}
        onEnd={onEnd}
      />,
    );
    fireEvent.press(getByTestId("end-confirm-dialog-keep-going"));
    expect(onKeepGoing).toHaveBeenCalledTimes(1);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it("'End' fires onEnd", () => {
    const onKeepGoing = jest.fn();
    const onEnd = jest.fn();
    const { getByTestId } = renderWithTheme(
      <EndConfirmDialogPresenter
        elapsed="0:30"
        onKeepGoing={onKeepGoing}
        onEnd={onEnd}
      />,
    );
    fireEvent.press(getByTestId("end-confirm-dialog-end"));
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onKeepGoing).not.toHaveBeenCalled();
  });

  it("tap outside dismisses via onKeepGoing and never ends (STORY-005 AC 5.4)", () => {
    const onKeepGoing = jest.fn();
    const onEnd = jest.fn();
    const { getByTestId } = renderWithTheme(
      <EndConfirmDialogPresenter
        elapsed="0:30"
        onKeepGoing={onKeepGoing}
        onEnd={onEnd}
      />,
    );
    fireEvent.press(getByTestId("end-confirm-dialog-outside"));
    expect(onKeepGoing).toHaveBeenCalledTimes(1);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it("Android back means 'Keep going', never 'End'", () => {
    const os = Platform.OS;
    Platform.OS = "android";
    try {
      const onKeepGoing = jest.fn();
      const onEnd = jest.fn();
      const { UNSAFE_getByType } = renderWithTheme(
        <EndConfirmDialogPresenter
          elapsed="0:30"
          onKeepGoing={onKeepGoing}
          onEnd={onEnd}
        />,
      );
      void act(() => UNSAFE_getByType(Modal).props.onRequestClose());
      expect(onKeepGoing).toHaveBeenCalledTimes(1);
      expect(onEnd).not.toHaveBeenCalled();
    } finally {
      Platform.OS = os;
    }
  });

  it("puts 'End' first and the safe answer last, with the discard words too", () => {
    const { getAllByRole, getByText } = renderWithTheme(
      <EndConfirmDialogPresenter
        elapsed=""
        variant="discard"
        onKeepGoing={jest.fn()}
        onEnd={jest.fn()}
      />,
    );
    expect(getByText("Discard workout?")).toBeTruthy();
    expect(getAllByRole("button").map((button) => button.props.testID)).toEqual(
      ["end-confirm-dialog-end", "end-confirm-dialog-keep-going"],
    );
    expect(getByText("Discard")).toBeTruthy();
    expect(getByText("Keep")).toBeTruthy();
  });

  it("honours a custom testID", () => {
    const { getByTestId } = renderWithTheme(
      <EndConfirmDialogPresenter
        elapsed="0:30"
        onKeepGoing={jest.fn()}
        onEnd={jest.fn()}
        testID="custom-end"
      />,
    );
    expect(getByTestId("custom-end")).toBeTruthy();
    expect(getByTestId("custom-end-end")).toBeTruthy();
    expect(getByTestId("custom-end-keep-going")).toBeTruthy();
  });
});
