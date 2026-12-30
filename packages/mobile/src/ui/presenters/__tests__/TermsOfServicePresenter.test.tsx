import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { TermsOfServicePresenter } from "../TermsOfServicePresenter";

describe("TermsOfServicePresenter", () => {
  it("renders the header title and last-updated line", () => {
    const { getByText } = renderWithTheme(
      <TermsOfServicePresenter onBack={jest.fn()} />,
    );
    expect(getByText("Terms of Service")).toBeTruthy();
    expect(getByText("Last Updated: 30 December 2026")).toBeTruthy();
  });

  it("renders every section title, numbered in order", () => {
    const { getByText } = renderWithTheme(
      <TermsOfServicePresenter onBack={jest.fn()} />,
    );
    expect(getByText("1. Acceptance of Terms")).toBeTruthy();
    expect(getByText("2. Use License")).toBeTruthy();
    expect(getByText("3. User Accounts")).toBeTruthy();
    expect(getByText("4. Subscriptions and Refunds")).toBeTruthy();
    expect(getByText("5. Health and Fitness Disclaimer")).toBeTruthy();
    expect(getByText("6. Limitation of Liability")).toBeTruthy();
    expect(getByText("7. Revisions")).toBeTruthy();
    expect(getByText("8. Contact Information")).toBeTruthy();
  });

  it("gives UK consumers their 14-day rights and where to ask", () => {
    const { getByText } = renderWithTheme(
      <TermsOfServicePresenter onBack={jest.fn()} />,
    );
    expect(getByText(/consumer in the UK.*1 January 2027/)).toBeTruthy();
    expect(getByText("• A renewal for 12 months or more")).toBeTruthy();
    expect(getByText(/Purchase History.*Google Play/)).toBeTruthy();
  });

  it("fires onBack when the header back affordance is tapped", () => {
    const onBack = jest.fn();
    const { getByTestId } = renderWithTheme(
      <TermsOfServicePresenter onBack={onBack} />,
    );
    fireEvent.press(getByTestId("terms-of-service-back"));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("renders the Use License sub-list", () => {
    const { getByText } = renderWithTheme(
      <TermsOfServicePresenter onBack={jest.fn()} />,
    );
    expect(getByText("• Modify or copy the materials")).toBeTruthy();
    expect(
      getByText("• Use the materials for any commercial purpose"),
    ).toBeTruthy();
  });
});
