import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, render } from "@testing-library/react-native";
import { useAuth } from "@/ui/hooks/useAuth";
import type { SignUpPresenter } from "@/ui/presenters/SignUpPresenter";
import { SignUpContainer } from "../SignUpContainer";

type Props = Parameters<typeof SignUpPresenter>[0];

const mockProbe: { props: Props | null } = { props: null };
jest.mock("@/ui/presenters/SignUpPresenter", () => ({
  SignUpPresenter: (props: Props) => {
    mockProbe.props = props;
    return null;
  },
}));
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock("@/ui/hooks/useAuth");

const store = new Map<string, string>();
const KEY = "persistence.email-updates.pending.v1:sam@example.com";
const signUp = jest.fn();
const signInWithOAuth = jest.fn(async () => undefined);

beforeEach(() => {
  jest.clearAllMocks();
  store.clear();
  jest
    .mocked(AsyncStorage.getItem)
    .mockImplementation(async (key) => store.get(key) ?? null);
  jest.mocked(AsyncStorage.setItem).mockImplementation(async (key, value) => {
    store.set(key, value);
  });
  jest.mocked(AsyncStorage.removeItem).mockImplementation(async (key) => {
    store.delete(key);
  });
  signUp.mockResolvedValue({
    confirmationRequired: true,
    mayAlreadyExist: false,
  });
  jest.mocked(useAuth).mockReturnValue({
    signUp,
    signInWithOAuth,
    signInWithApple: jest.fn(),
  } as never);
});

async function submit(ticked: boolean) {
  render(<SignUpContainer />);
  act(() => {
    mockProbe.props!.onEmailChange("Sam@example.com");
    mockProbe.props!.onPasswordChange("password1");
    mockProbe.props!.onConfirmPasswordChange("password1");
    if (ticked) mockProbe.props!.onEmailUpdatesChange(true);
  });
  await act(async () => {
    await mockProbe.props!.onSubmit();
  });
}

const held = () => JSON.parse(store.get(KEY) ?? "null");

describe("SignUpContainer — the email box", () => {
  it("starts unticked and never blocks signing up", async () => {
    await submit(false);
    expect(signUp).toHaveBeenCalledTimes(1);
    expect(mockProbe.props!.emailUpdates).toBe(false);
    expect(held()).toEqual({
      wants: false,
      surface: "app_sign_up",
      wording: "box-1",
    });
  });

  it("keeps a yes until the address can be confirmed", async () => {
    await submit(true);
    expect(held()).toEqual({
      wants: true,
      surface: "app_sign_up",
      wording: "box-1",
    });
  });

  it("has the answer kept before the session can appear", async () => {
    signUp.mockImplementation(async () => {
      expect(held()?.wants).toBe(true);
      return { confirmationRequired: false, mayAlreadyExist: false };
    });
    await submit(true);
    expect(held()?.wants).toBe(true);
  });

  it("records nothing when the address may already have an account", async () => {
    signUp.mockResolvedValue({
      confirmationRequired: true,
      mayAlreadyExist: true,
    });
    await submit(true);
    expect(held()).toBeNull();
  });

  it("records nothing when signing up fails", async () => {
    signUp.mockRejectedValue(new Error("no"));
    await submit(true);
    expect(held()).toBeNull();
    expect(mockProbe.props!.error).toBe("no");
  });

  it("records nothing for Google, which has its own question", async () => {
    render(<SignUpContainer />);
    act(() => mockProbe.props!.onEmailUpdatesChange(true));
    await act(async () => {
      await mockProbe.props!.onOAuth("google");
    });
    expect(store.size).toBe(0);
  });
});
