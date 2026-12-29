import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  PrivacySettingsPresenter,
  type PrivacySettingsPresenterProps,
} from "../PrivacySettingsPresenter";

function setup(overrides: Partial<PrivacySettingsPresenterProps> = {}) {
  const props: PrivacySettingsPresenterProps = {
    isLoading: false,
    isProfilePublic: false,
    onUpdateVisibility: jest.fn(),
    onBack: jest.fn(),
    onOpenPrivacyPolicy: jest.fn(),
    onOpenTerms: jest.fn(),
    onDeleteAccount: jest.fn(),
    emailUpdatesOn: false,
    emailUpdatesReady: true,
    emailUpdatesFailed: false,
    onSetEmailUpdates: jest.fn(),
    metaAttributionAvailable: false,
    metaAttributionEnabled: false,
    onSetMetaAttributionEnabled: jest.fn(),
    showTemplateWorkouts: true,
    onSetShowTemplateWorkouts: jest.fn(),
    ...overrides,
  };
  return { props, ...renderWithTheme(<PrivacySettingsPresenter {...props} />) };
}

describe("PrivacySettingsPresenter — account deletion (Apple 5.1.1(v))", () => {
  it("renders a destructive Delete Account row that fires onDeleteAccount", () => {
    const { props, getByTestId } = setup();
    fireEvent.press(getByTestId("privacy-settings-delete-account"));
    expect(props.onDeleteAccount).toHaveBeenCalledTimes(1);
  });

  it("warns up-front that deleting the account does NOT cancel an Apple subscription (5.1.1(v))", () => {
    // Apple bills the subscription at the account level; account deletion
    // can't stop it, so the section must tell the user to cancel it in the
    // App Store (mirrors the confirm dialog's notice).
    const { queryByText } = setup();
    expect(queryByText(/active Apple subscription/i)).not.toBeNull();
    expect(queryByText(/Settings → Subscriptions/i)).not.toBeNull();
  });

  it("no longer promises account deletion via support", () => {
    const { queryByText } = setup();
    // The old footer falsely promised "account deletion at any time by
    // contacting support" — reviewers test this. It must be gone.
    expect(queryByText(/account deletion/i)).toBeNull();
    expect(
      queryByText(/Contact support to request a copy of your data\./i),
    ).not.toBeNull();
  });

  it("does not render the delete row while loading", () => {
    const { queryByTestId } = setup({ isLoading: true });
    expect(queryByTestId("privacy-settings-delete-account")).toBeNull();
    expect(queryByTestId("privacy-settings-loader")).not.toBeNull();
  });
});

describe("PrivacySettingsPresenter — workout library", () => {
  it("renders the template preference and forwards switch changes", () => {
    const { props, getByLabelText } = setup({ showTemplateWorkouts: true });

    fireEvent(getByLabelText("Show template workouts"), "valueChange", false);

    expect(props.onSetShowTemplateWorkouts).toHaveBeenCalledWith(false);
  });
});

describe("PrivacySettingsPresenter — Profile Visibility hidden (v1 launch)", () => {
  it("does NOT render the Profile Visibility section or a Public option", () => {
    // v1 removes public discoverability entirely — no discovery UI /
    // moderation yet (Apple Guideline 1.2 de-risk). With no real choice
    // left, the whole section is hidden so there's no path to go public.
    const { queryByTestId, queryByText } = setup({ isProfilePublic: true });
    expect(queryByTestId("privacy-settings-option-public")).toBeNull();
    expect(queryByTestId("privacy-settings-option-private")).toBeNull();
    expect(queryByText("Profile Visibility")).toBeNull();
  });

  it("still renders the Legal + Delete Account sections", () => {
    // Removing the visibility section must leave the App-Store-required
    // Legal links + account-deletion affordance intact.
    const { queryByTestId } = setup();
    expect(queryByTestId("privacy-settings-policy")).not.toBeNull();
    expect(queryByTestId("privacy-settings-terms")).not.toBeNull();
    expect(queryByTestId("privacy-settings-delete-account")).not.toBeNull();
  });
});

describe("PrivacySettingsPresenter — Email updates (PER-266)", () => {
  const body =
    "Product updates, tips and offers by email. You can unsubscribe at any time.";

  it("shows the switch with its name, state and what it does", () => {
    const { props, getByTestId } = setup({ emailUpdatesOn: true });
    const toggle = getByTestId("privacy-settings-email-switch");

    expect(toggle.props.accessibilityLabel).toBe("Email updates");
    expect(toggle.props.accessibilityHint).toBe(body);
    expect(toggle.props.value).toBe(true);
    expect(toggle.props.disabled).toBe(false);
    fireEvent(toggle, "valueChange", false);
    expect(props.onSetEmailUpdates).toHaveBeenCalledWith(false);
  });

  it("can't be moved before its position is known", () => {
    const { getByTestId } = setup({ emailUpdatesReady: false });
    expect(getByTestId("privacy-settings-email-switch").props.disabled).toBe(
      true,
    );
  });

  it("shows a failed save", () => {
    const failed = "We couldn’t save that change. Please try again.";
    expect(setup().queryByText(failed)).toBeNull();
    expect(
      setup({ emailUpdatesFailed: true }).getByText(failed).props
        .accessibilityRole,
    ).toBe("alert");
  });

  it("sits above advertising measurement", () => {
    const { toJSON } = setup({ metaAttributionAvailable: true });
    const tree = JSON.stringify(toJSON());
    expect(tree.indexOf("privacy-settings-email-updates")).toBeLessThan(
      tree.indexOf("privacy-settings-meta-attribution"),
    );
  });

  it("marks the section titles as headings and the legal rows as buttons", () => {
    const { getByText, getByTestId } = setup();
    for (const title of ["Workout library", "Data & Privacy", "Legal"]) {
      expect(getByText(title).props.accessibilityRole).toBe("header");
    }
    for (const id of ["privacy-settings-policy", "privacy-settings-terms"]) {
      expect(getByTestId(id).props.accessibilityRole).toBe("button");
    }
  });
});
