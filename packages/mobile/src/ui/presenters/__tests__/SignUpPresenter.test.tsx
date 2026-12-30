import { StyleSheet } from "react-native";
import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { SignUpPresenter } from "../SignUpPresenter";

const defaultProps = {
  email: "",
  password: "",
  confirmPassword: "",
  emailUpdates: false,
  onEmailUpdatesChange: jest.fn(),
  onEmailChange: jest.fn(),
  onPasswordChange: jest.fn(),
  onConfirmPasswordChange: jest.fn(),
  onSubmit: jest.fn(),
  onOAuth: jest.fn(),
  onSignIn: jest.fn(),
  isLoading: false,
  oauthLoading: null as null,
  error: null as string | null,
  confirmationSent: false,
};

describe("SignUpPresenter", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders screen title and subtitle", () => {
    const { getByTestId, getByText } = renderWithTheme(
      <SignUpPresenter {...defaultProps} />,
    );
    expect(getByTestId("screen-title")).toBeTruthy();
    expect(getByText("Start tracking your progress")).toBeTruthy();
  });

  it("renders email, password, and confirm password inputs", () => {
    const { getByTestId, getAllByLabelText } = renderWithTheme(
      <SignUpPresenter {...defaultProps} />,
    );
    expect(getByTestId("email")).toBeTruthy();
    expect(getByTestId("password")).toBeTruthy();
    expect(getByTestId("confirm-password")).toBeTruthy();
    expect(getAllByLabelText("Show password")).toHaveLength(2);
  });

  it("shows live confirmation when the password values match", () => {
    const { getByText, queryByText, rerender } = renderWithTheme(
      <SignUpPresenter
        {...defaultProps}
        password="correct horse"
        confirmPassword="correct horse"
      />,
    );
    expect(getByText("Passwords match")).toBeTruthy();

    rerender(
      <SignUpPresenter
        {...defaultProps}
        password="correct horse"
        confirmPassword="correct house"
      />,
    );
    expect(queryByText("Passwords match")).toBeNull();
    expect(getByText("Passwords do not match")).toBeTruthy();
  });

  it("renders create account button", () => {
    const { getByTestId } = renderWithTheme(
      <SignUpPresenter {...defaultProps} />,
    );
    expect(getByTestId("sign-up")).toBeTruthy();
  });

  it("renders sign-in link", () => {
    const { getByTestId } = renderWithTheme(
      <SignUpPresenter {...defaultProps} />,
    );
    expect(getByTestId("sign-in-link")).toBeTruthy();
  });

  it("fires onSubmit when create account button pressed", () => {
    const onSubmit = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SignUpPresenter {...defaultProps} onSubmit={onSubmit} />,
    );
    fireEvent.press(getByTestId("sign-up"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("fires onOAuth when Google button pressed", () => {
    const onOAuth = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SignUpPresenter {...defaultProps} onOAuth={onOAuth} />,
    );
    fireEvent.press(getByTestId("google-oauth"));
    expect(onOAuth).toHaveBeenCalledWith("google");
  });

  it("fires onOAuth with apple when Apple button pressed", () => {
    const onOAuth = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SignUpPresenter {...defaultProps} onOAuth={onOAuth} />,
    );
    // NOT fireEvent.press: RNTL resolves a synthetic press by walking up to the
    // outermost `onPress`, which here is this test's own prop on
    // <AppleSignInButton> — so the assertion passes even if the component never
    // wires anything to Apple's button. Invoking the prop on the button host is
    // what ASAuthorizationAppleIDButton actually does on device.
    getByTestId("apple-oauth").props.onPress();
    expect(onOAuth).toHaveBeenCalledWith("apple");
  });

  it("fires onSignIn when link pressed", () => {
    const onSignIn = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SignUpPresenter {...defaultProps} onSignIn={onSignIn} />,
    );
    fireEvent.press(getByTestId("sign-in-link"));
    expect(onSignIn).toHaveBeenCalledTimes(1);
  });

  it("displays error message when error is set", () => {
    const { getByTestId } = renderWithTheme(
      <SignUpPresenter {...defaultProps} error="Email already taken" />,
    );
    expect(getByTestId("error-message")).toBeTruthy();
  });

  it("shows loading state on submit button", () => {
    const { getByTestId } = renderWithTheme(
      <SignUpPresenter {...defaultProps} isLoading />,
    );
    expect(getByTestId("sign-up-spinner")).toBeTruthy();
  });

  // The dead-end fix: when Supabase silently sends nothing because the address is
  // already taken, this screen must NOT say "check your email".
  it("swaps the copy to sign-in guidance when the email may already exist", () => {
    const { getByTestId } = renderWithTheme(
      <SignUpPresenter {...defaultProps} confirmationSent mayAlreadyExist />,
    );
    const msg = getByTestId("confirmation-message");
    expect(msg).toBeTruthy();
    const text = JSON.stringify(msg.props.children);
    expect(text).toMatch(/already have an account/i);
    expect(text).toMatch(/sign in/i);
    expect(text).toMatch(/30 days/);
    // Deliberately NOT asserting the absence of "check your email": the copy is
    // hedged so it stays true if the already-exists hint misfires (Inspector
    // Brad). What must be gone is the UNCONDITIONAL promise that an email is on
    // its way — it now only applies "if you've just registered".
    expect(text).toMatch(/if you've just registered/i);
    // The route out is the existing CTA.
    expect(getByTestId("back-to-sign-in")).toBeTruthy();
  });

  it("keeps the check-your-email copy for a genuine new sign-up", () => {
    const { getByTestId } = renderWithTheme(
      <SignUpPresenter {...defaultProps} confirmationSent />,
    );
    const text = JSON.stringify(
      getByTestId("confirmation-message").props.children,
    );
    expect(text).toMatch(/Check your email/i);
    expect(text).not.toMatch(/already have an account/i);
  });

  it("shows confirmation message when confirmationSent is true", () => {
    const { getByTestId, queryByTestId } = renderWithTheme(
      <SignUpPresenter {...defaultProps} confirmationSent />,
    );
    expect(getByTestId("confirmation-message")).toBeTruthy();
    expect(getByTestId("back-to-sign-in")).toBeTruthy();
    // Form should be hidden
    expect(queryByTestId("email")).toBeNull();
  });

  it("delegates the Apple row to Apple's own button — no app-drawn label or glyph", () => {
    // App Store Guideline 4 guard. Every other Apple assertion in this suite
    // passes whether the row is Apple's component or a hand-drawn
    // <OAuthButton>, so nothing pinned THIS screen to the compliant one — and
    // the screen is where the rejection actually happened. Reverting to
    // <OAuthButton label="Continue with Apple" icon={"\uF8FF"}> would restore
    // exactly what App Review rejected in build 1.0 (39).
    const { queryByText, toJSON } = renderWithTheme(
      <SignUpPresenter {...defaultProps} />,
    );
    expect(queryByText("Continue with Apple")).toBeNull();
    expect(JSON.stringify(toJSON())).not.toContain("\uF8FF");
    // The Google button beside it IS still app-drawn, which proves the two
    // assertions above are specific to the Apple row rather than vacuous.
    expect(queryByText("Continue with Google")).toBeTruthy();
  });
});

describe("SignUpPresenter safe area (Brad, 15 Dec)", () => {
  it("keeps the form inside the status bar and home indicator insets", () => {
    const { getByTestId } = renderWithTheme(
      <SignUpPresenter {...defaultProps} />,
    );
    // renderWithTheme's device: 44pt top, 34pt bottom.
    expect(
      StyleSheet.flatten(getByTestId("sign-up-screen").props.style),
    ).toMatchObject({ paddingTop: 44, paddingBottom: 34 });
  });
});

describe("SignUpPresenter — the email box (PER-266)", () => {
  const words =
    "Email me product updates, tips and offers. You can unsubscribe at any time.";

  it("starts unticked, between Confirm Password and Create Account", () => {
    const { getByTestId, getByText, toJSON } = renderWithTheme(
      <SignUpPresenter {...defaultProps} />,
    );
    expect(getByText(words)).toBeTruthy();
    expect(getByTestId("email-updates-box").props.accessibilityState).toEqual({
      checked: false,
      disabled: false,
    });
    const tree = JSON.stringify(toJSON());
    expect(tree.indexOf('"email-updates-box"')).toBeGreaterThan(
      tree.indexOf('"confirm-password"'),
    );
    expect(tree.indexOf('"email-updates-box"')).toBeLessThan(
      tree.indexOf('"sign-up"'),
    );
  });

  it("ticks and unticks", () => {
    const onEmailUpdatesChange = jest.fn();
    const { getByTestId, rerender } = renderWithTheme(
      <SignUpPresenter
        {...defaultProps}
        onEmailUpdatesChange={onEmailUpdatesChange}
      />,
    );
    fireEvent.press(getByTestId("email-updates-box"));
    expect(onEmailUpdatesChange).toHaveBeenLastCalledWith(true);

    rerender(
      <SignUpPresenter
        {...defaultProps}
        emailUpdates
        onEmailUpdatesChange={onEmailUpdatesChange}
      />,
    );
    expect(
      getByTestId("email-updates-box").props.accessibilityState.checked,
    ).toBe(true);
  });
});
