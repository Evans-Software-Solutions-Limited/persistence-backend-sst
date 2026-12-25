import { setCurrentLanguage, t } from "@persistence/i18n";
import { act, fireEvent, within } from "@testing-library/react-native";

import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  ProfileDrawerPresenter,
  type ProfileDrawerPresenterProps,
  tierBadge,
  tierPillTone,
} from "../ProfileDrawerPresenter";

/**
 * Spec: specs/08-profile-settings/requirements.md
 *       STORY-001/002/003/004/005/006/007
 *       specs/08-profile-settings/design.md § <ProfileDrawerPresenter>
 */

const baseProps: ProfileDrawerPresenterProps = {
  visible: true,
  onClose: jest.fn(),
  profile: {
    name: "Bradley Evans",
    email: "brad@example.com",
    initials: "BE",
    age: 28,
    weightKg: 79.8,
  },
  subscription: {
    tier: "premium",
    inTrial: true,
  },
  healthConnected: true,
  mode: "athlete",
  appearance: "dark" as const,
  isTrainerEligible: false,
  clientCount: undefined,
  onSwitchMode: jest.fn(),
  onOpenProfile: jest.fn(),
  onOpenHealth: jest.fn(),
  onOpenSubscription: jest.fn(),
  onOpenNotifications: jest.fn(),
  onOpenSettings: jest.fn(),
  onDeleteAccount: jest.fn(),
  onSignOut: jest.fn(),
};

function renderDrawer(overrides: Partial<ProfileDrawerPresenterProps> = {}) {
  return renderWithTheme(
    <ProfileDrawerPresenter {...baseProps} {...overrides} />,
  );
}

describe("tierBadge / tierPillTone", () => {
  it("maps tiers to badge labels", () => {
    expect(tierBadge("free")).toBeNull();
    expect(tierBadge("premium")).toBe("PREMIUM");
    expect(tierBadge("individual_trainer")).toBe("COACH");
    expect(tierBadge("start_up_coach_plus")).toBe("COACH");
    expect(tierBadge("coach")).toBe("COACH");
    expect(tierBadge("coach_pro")).toBe("COACH");
  });

  it("maps tiers to pill tones", () => {
    expect(tierPillTone("free")).toBe("neutral");
    expect(tierPillTone("premium")).toBe("gold");
    expect(tierPillTone("individual_trainer")).toBe("neutral");
  });
});

describe("ProfileDrawerPresenter", () => {
  it("renders the identity block (name, email, profile-details sub w/ age)", () => {
    const { getByText } = renderDrawer();
    expect(getByText("Bradley Evans")).toBeTruthy();
    expect(getByText("brad@example.com")).toBeTruthy();
    // profile-details sub joins name · age · weight (legacy "<v>kg" format,
    // no space / no forced decimal — byte-identical to pre-preference output).
    expect(getByText("Bradley Evans · 28 · 79.8kg")).toBeTruthy();
  });

  it("renders the profile-details sub weight in lb when weightUnit is lb", () => {
    const { getByText } = renderDrawer({
      profile: { ...baseProps.profile!, weightUnit: "lb" },
    });
    // 79.8 kg -> 175.9 lb via weightInUnit (1dp).
    expect(getByText("Bradley Evans · 28 · 175.9lb")).toBeTruthy();
  });

  it("no longer shows a Workout library row in coach mode (relocated to Coach You, device-QA #5)", () => {
    const { queryByTestId } = renderDrawer({
      mode: "coach",
      isTrainerEligible: true,
    });
    // The coach Workout Library moved out of the settings drawer onto Coach You;
    // the drawer is now a mode-symmetric identity/account launcher.
    expect(queryByTestId("row-workout-library")).toBeNull();
  });

  it("renders the PREMIUM + trial pills from subscription", () => {
    const { getAllByText, getByText } = renderDrawer();
    // Once, beside the name: the subscription row has no pill.
    expect(getAllByText("PREMIUM")).toHaveLength(1);
    expect(getByText("FREE TRIAL")).toBeTruthy();
  });

  it("omits age from the sub when DOB-derived age is null", () => {
    const { getByText } = renderDrawer({
      profile: { ...baseProps.profile!, age: null },
    });
    expect(getByText("Bradley Evans · 79.8kg")).toBeTruthy();
  });

  it("does NOT render the mode-switch card when ineligible", () => {
    const { queryByTestId } = renderDrawer({ isTrainerEligible: false });
    expect(queryByTestId("mode-switch-card")).toBeNull();
  });

  it("PER-77: keeps the switch-to-athlete card in coach mode while eligibility is unknown (subscription loading/stalled/offline)", () => {
    // `isTrainerEligible` is false until the subscription request answers;
    // a coach whose request is stalled must still be able to leave.
    const onSwitchMode = jest.fn();
    const { getByTestId } = renderDrawer({
      isTrainerEligible: false,
      mode: "coach",
      onSwitchMode,
    });
    expect(getByTestId("mode-switch-card")).toBeTruthy();
    fireEvent.press(getByTestId("mode-switch-card-cta"));
    expect(onSwitchMode).toHaveBeenCalledWith("athlete");
  });

  it("renders the mode-switch card when trainer-eligible (AC 3.1)", () => {
    const { getByTestId } = renderDrawer({ isTrainerEligible: true });
    expect(getByTestId("mode-switch-card")).toBeTruthy();
  });

  it("fires onSwitchMode from the card CTA", () => {
    const onSwitchMode = jest.fn();
    const { getByTestId } = renderDrawer({
      isTrainerEligible: true,
      mode: "athlete",
      onSwitchMode,
    });
    fireEvent.press(getByTestId("mode-switch-card-cta"));
    expect(onSwitchMode).toHaveBeenCalledWith("coach");
  });

  it("renders a COACH badge on the avatar in coach mode", () => {
    const { getByText } = renderDrawer({
      isTrainerEligible: true,
      mode: "coach",
    });
    expect(getByText("COACH")).toBeTruthy();
  });

  it("wires every row to its handler", () => {
    const handlers = {
      onOpenProfile: jest.fn(),
      onOpenHealth: jest.fn(),
      onOpenSubscription: jest.fn(),
      onOpenNotifications: jest.fn(),
      onOpenSettings: jest.fn(),
    };
    const { getByTestId } = renderDrawer(handlers);

    fireEvent.press(getByTestId("row-profile-details"));
    fireEvent.press(getByTestId("row-health"));
    fireEvent.press(getByTestId("row-subscription"));
    fireEvent.press(getByTestId("row-notifications"));
    fireEvent.press(getByTestId("row-settings"));

    expect(handlers.onOpenProfile).toHaveBeenCalledTimes(1);
    expect(handlers.onOpenHealth).toHaveBeenCalledTimes(1);
    expect(handlers.onOpenSubscription).toHaveBeenCalledTimes(1);
    expect(handlers.onOpenNotifications).toHaveBeenCalledTimes(1);
    expect(handlers.onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it("renders the health-connected dot only when connected", () => {
    const { queryByTestId, rerender } = renderDrawer({ healthConnected: true });
    expect(queryByTestId("health-connected-dot")).toBeTruthy();

    rerender(<ProfileDrawerPresenter {...baseProps} healthConnected={false} />);
    expect(queryByTestId("health-connected-dot")).toBeNull();
  });

  it("hides Manage subscription while subscription is unresolved", () => {
    const { queryByTestId } = renderDrawer({ subscription: undefined });
    expect(queryByTestId("row-subscription")).toBeNull();
  });

  it("renders a loading state when profile is undefined", () => {
    const { getByText, queryByTestId } = renderDrawer({ profile: undefined });
    expect(getByText("Loading…")).toBeTruthy();
    // No error affordance while merely loading.
    expect(queryByTestId("profile-drawer-error")).toBeNull();
  });

  it("renders an error + retry instead of an infinite loader when errored (QA-9)", () => {
    const onRetryProfile = jest.fn();
    const { getByText, getByTestId, queryByText } = renderDrawer({
      profile: undefined,
      profileErrored: true,
      onRetryProfile,
    });
    // No stuck "Loading…" — an actionable error headline instead.
    expect(queryByText("Loading…")).toBeNull();
    expect(getByText("Couldn't load profile")).toBeTruthy();
    expect(getByTestId("profile-drawer-error")).toBeTruthy();

    fireEvent.press(getByTestId("profile-drawer-retry"));
    expect(onRetryProfile).toHaveBeenCalledTimes(1);
  });

  it("errored state omits the retry button when no handler is provided", () => {
    const { getByTestId, queryByTestId } = renderDrawer({
      profile: undefined,
      profileErrored: true,
      onRetryProfile: undefined,
    });
    expect(getByTestId("profile-drawer-error")).toBeTruthy();
    expect(queryByTestId("profile-drawer-retry")).toBeNull();
  });

  it("loading state close button fires onClose", () => {
    // Close icon removed per owner decision. Backdrop tap + drag-down
    // dismiss the drawer in both loading and loaded states.
  });

  it.each([
    ["free", "Free", null],
    ["premium_plus", "Premium+", "PREMIUM+"],
    ["individual_trainer", "Start Up Coach", "COACH"],
  ] as const)(
    "on the %s plan, Manage subscription says just %s",
    (tier, name, pill) => {
      const view = renderDrawer({ subscription: { tier, inTrial: true } });
      const row = within(view.getByTestId("row-subscription"));
      const text = row
        .getAllByText(/./)
        .map((n) => [n.props.children].flat().join(""));
      expect(text).toEqual(["Manage subscription", name]);
      expect(view.queryAllByText(/^(PREMIUM|PREMIUM\+|COACH)$/)).toHaveLength(
        pill ? 1 : 0,
      );
      if (pill) expect(view.getByText(pill)).toBeTruthy();
      expect(view.queryByText("TRAINER")).toBeNull();
    },
  );

  it("asks to connect health until it is connected", () => {
    const view = renderDrawer({ healthConnected: false });
    expect(view.getByText("Connect to health data")).toBeTruthy();
    expect(view.getByText("Not connected")).toBeTruthy();
    view.rerender(<ProfileDrawerPresenter {...baseProps} healthConnected />);
    expect(view.queryByText("Connect to health data")).toBeNull();
    expect(view.getByText("Health data")).toBeTruthy();
    expect(view.getByText("Apple Health connected")).toBeTruthy();
  });

  it("sign-out: tapping the row opens the confirm dialog, confirm fires onSignOut", () => {
    const onSignOut = jest.fn();
    const { getByTestId, queryByTestId } = renderDrawer({ onSignOut });

    // Dialog not shown initially.
    expect(queryByTestId("sign-out-confirm")).toBeNull();

    fireEvent.press(getByTestId("sign-out-row"));
    expect(getByTestId("sign-out-confirm")).toBeTruthy();

    fireEvent.press(getByTestId("sign-out-confirm-confirm"));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it("sign-out: cancel closes the dialog without firing onSignOut", () => {
    const onSignOut = jest.fn();
    const { getByTestId, queryByTestId } = renderDrawer({ onSignOut });

    fireEvent.press(getByTestId("sign-out-row"));
    fireEvent.press(getByTestId("sign-out-confirm-cancel"));
    expect(queryByTestId("sign-out-confirm")).toBeNull();
    expect(onSignOut).not.toHaveBeenCalled();
  });

  // App Store Guideline 5.1.1(v) — App Review rejected build 38 for having no
  // findable account-deletion option. These three tests pin the fix: the row is
  // present and named, it fires, and — critically — it survives the drawer's
  // profile-didn't-load state, which previously early-returned past every row.
  it("account deletion: the drawer offers a named Delete account row", () => {
    const { getByTestId, getByText } = renderDrawer({});
    expect(getByTestId("row-delete-account")).toBeTruthy();
    expect(getByText("Delete account")).toBeTruthy();
  });

  it("account deletion: the row fires onDeleteAccount", () => {
    const onDeleteAccount = jest.fn();
    const { getByTestId } = renderDrawer({ onDeleteAccount });

    fireEvent.press(getByTestId("row-delete-account"));
    expect(onDeleteAccount).toHaveBeenCalledTimes(1);
  });

  it("account deletion: stays reachable when the profile fetch fails", () => {
    const onDeleteAccount = jest.fn();
    const { getByTestId } = renderDrawer({
      profile: undefined,
      profileErrored: true,
      onDeleteAccount,
    });

    // The errored body renders — and deletion is still on it.
    expect(getByTestId("profile-drawer-error")).toBeTruthy();
    fireEvent.press(getByTestId("row-delete-account"));
    expect(onDeleteAccount).toHaveBeenCalledTimes(1);
  });

  it("account deletion: stays reachable while the profile is still loading", () => {
    const onDeleteAccount = jest.fn();
    const { getByTestId } = renderDrawer({
      profile: undefined,
      onDeleteAccount,
    });

    fireEvent.press(getByTestId("row-delete-account"));
    expect(onDeleteAccount).toHaveBeenCalledTimes(1);
  });

  it("fires onClose from the header close button", () => {
    // Close icon removed per owner decision (backdrop tap + drag-down are
    // sufficient). This test is retained as a no-op marker for the decision.
  });
});

describe("the Language row (PER-246, canvas L1 and L5)", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it("is left out while there is one language", () => {
    const view = renderDrawer();
    expect(view.queryByTestId("row-language")).toBeNull();
    expect(view.queryByText("Language")).toBeNull();
  });

  it("opens the setting, and the open menu switches with it", () => {
    const onOpenLanguage = jest.fn();
    const view = renderDrawer({ onOpenLanguage });
    expect(view.getByText("English")).toBeTruthy();
    fireEvent.press(view.getByTestId("row-language"));
    expect(onOpenLanguage).toHaveBeenCalledTimes(1);

    act(() => setCurrentLanguage("de"));
    for (const text of [
      "Profil bearbeiten",
      "Health-Daten",
      "Apple Health verbunden",
      "Abo verwalten",
      "Mitteilungen",
      "Tägliche Erinnerung · 07:00",
      "Datenschutz",
      "Sprache",
      "Deutsch",
      "Konto löschen",
      "Abmelden",
      "Du kannst dich jederzeit wieder anmelden",
    ])
      expect(view.getByText(text)).toBeTruthy();
  });
});

describe("the Appearance row (PER-261)", () => {
  it("is left out where it can't be chosen", () => {
    const view = renderDrawer({});
    expect(view.queryByTestId("row-appearance")).toBeNull();
    expect(view.queryByText("Appearance")).toBeNull();
  });

  it.each([
    ["dark", "Dark"],
    ["light", "Light"],
    ["system", "Automatic"],
  ] as const)(
    "shows %s as %s, between Language and Country",
    (choice, name) => {
      const onOpenAppearance = jest.fn();
      const view = renderDrawer({
        appearance: choice,
        onOpenAppearance,
        onOpenLanguage: jest.fn(),
        onOpenFoodMarket: jest.fn(),
      });
      const order = view
        .getAllByTestId(/^row-(language|appearance|food-market)$/)
        .map((row) => row.props.testID);
      expect([...new Set(order)]).toEqual([
        "row-language",
        "row-appearance",
        "row-food-market",
      ]);
      expect(view.getByText(name)).toBeTruthy();
      fireEvent.press(view.getByTestId("row-appearance"));
      expect(onOpenAppearance).toHaveBeenCalledTimes(1);
    },
  );
});

describe("the Country row (PER-246)", () => {
  it("is left out while the UK is the only market", () => {
    const view = renderDrawer({ foodMarket: "en-GB" });
    expect(view.queryByTestId("row-food-market")).toBeNull();
    expect(view.queryByText("Country")).toBeNull();
  });

  it.each([
    [undefined, "United Kingdom"],
    ["en-GB", "United Kingdom"],
    ["de-DE", "Germany"],
  ] as const)("shows the market %s as %s and opens it", (foodMarket, name) => {
    const onOpenFoodMarket = jest.fn();
    const view = renderDrawer({ foodMarket, onOpenFoodMarket });
    expect(view.getByText("Country")).toBeTruthy();
    expect(view.getByText(name)).toBeTruthy();
    fireEvent.press(view.getByTestId("row-food-market"));
    expect(onOpenFoodMarket).toHaveBeenCalledTimes(1);
  });
});
