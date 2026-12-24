import { act } from "@testing-library/react-native";
import { Text } from "react-native";

import {
  expectOneVisibleGlow,
  inScreenLayout,
  renderWithTheme,
} from "../../../../__tests__/test-utils";
import { useUserMode } from "@/state/user-mode";
import { CoachTabPresenter } from "@/ui/presenters/CoachTabPresenter";
import { CoachTodayPresenter } from "@/ui/presenters/coachNotifications/CoachTodayPresenter";
import { ClientsListPresenter } from "@/ui/presenters/coach/ClientsListPresenter";
import {
  FIXED_NOW,
  makeTrainerClients,
} from "@/ui/presenters/coach/__tests__/trainerClients.fixture";
import { PlansShoppingListPresenter } from "@/ui/presenters/fuel/PlansShoppingListPresenter";
import { MealprintPage } from "@/ui/presenters/mealprint/MealprintChrome";
import { SignInPresenter } from "@/ui/presenters/SignInPresenter";
import { TogetherBlockedPresenter } from "@/ui/presenters/TogetherBlockedPresenter";

/**
 * PER-167: a sample of screens that drew no glow (or hid one behind an opaque
 * `$bg` root) now show the shared one, rendered the way the navigator renders
 * them, and screens that used to draw their own don't draw a second.
 */

const noop = () => {};

afterEach(() => {
  act(() => useUserMode.setState({ mode: "athlete" }));
});

describe("athlete screens show the cyan glow", () => {
  it("Coach tab (its root was opaque $bg)", () => {
    const view = renderWithTheme(
      inScreenLayout(
        <CoachTabPresenter
          coaches={[]}
          selected={null}
          isLoading
          isRefreshing={false}
          onSelect={noop}
          onRefresh={noop}
          onLeave={noop}
          isLeaving={false}
        />,
      ),
    );
    expect(view.getByTestId("coach-tab-loading")).toBeTruthy();
    expectOneVisibleGlow(view, "athlete");
  });

  it("Mealprint (MealprintChrome's root was opaque $bg)", () => {
    const view = renderWithTheme(
      inScreenLayout(
        <MealprintPage title="Mealprint" onBack={noop} testID="mealprint-page">
          <Text>Day plan</Text>
        </MealprintPage>,
      ),
    );
    expect(view.getByText("Day plan")).toBeTruthy();
    expectOneVisibleGlow(view, "athlete");
  });

  it("Shopping list (N23; its root was opaque $bg)", () => {
    const view = renderWithTheme(
      inScreenLayout(
        <PlansShoppingListPresenter
          view="list"
          chips={[{ key: "p1", label: "Training day" }]}
          done={0}
          total={1}
          aisles={[
            {
              aisle: "Cupboard",
              items: [
                { id: "i1", name: "Oats", quantity: "160 g", ticked: false },
              ],
            },
          ]}
          refreshing={false}
          onRefresh={noop}
          onToggle={noop}
          onBack={noop}
          onAdd={noop}
          onRetry={noop}
          onClear={noop}
        />,
      ),
    );
    expect(view.getByText("Shopping list")).toBeTruthy();
    expectOneVisibleGlow(view, "athlete");
  });

  it("Sign in moves from its own two-layer gradient to the shared glow", () => {
    useUserMode.setState({ mode: "coach", isTrainerEligible: true });
    const view = renderWithTheme(
      inScreenLayout(
        <SignInPresenter
          email=""
          password=""
          onEmailChange={noop}
          onPasswordChange={noop}
          onSubmit={noop}
          onOAuth={noop}
          onForgotPassword={noop}
          onSignUp={noop}
          isLoading={false}
          oauthLoading={null}
          error={null}
        />,
        "athlete",
      ),
    );
    expect(view.getByTestId("sign-in-screen")).toBeTruthy();
    // Exactly one glow, cyan: the legacy LinearGradient layers are gone.
    expectOneVisibleGlow(view, "athlete");
    expect(view.UNSAFE_queryAllByProps({ colors: expect.anything() })).toEqual(
      [],
    );
  });

  it("a screen that drew its own ScreenGlow now draws only the shared one", () => {
    const view = renderWithTheme(
      inScreenLayout(
        <TogetherBlockedPresenter people={[]} onUnblock={noop} onBack={noop} />,
      ),
    );
    expect(view.getByTestId("together-blocked")).toBeTruthy();
    expectOneVisibleGlow(view, "athlete");
  });
});

describe("coach-mode screens show the violet glow", () => {
  beforeEach(() => {
    useUserMode.setState({ mode: "coach", isTrainerEligible: true });
  });

  it("coach Today", () => {
    const view = renderWithTheme(
      inScreenLayout(
        <CoachTodayPresenter
          dateLabel="Thu 3 Dec"
          cells={[]}
          sessions={[]}
          filters={[]}
          filter="all"
          rows={[]}
          moreLabel={null}
          notice={null}
          isLoading={false}
          loadError={null}
          isRefreshing={false}
          onRefresh={noop}
          onFilter={noop}
          onShowMore={noop}
          onShowCalendar={noop}
          onOpenPerson={noop}
          onAction={noop}
          onOpenSession={noop}
          onSessionAction={noop}
        />,
      ),
    );
    expectOneVisibleGlow(view, "coach");
  });

  it("Clients", () => {
    const view = renderWithTheme(
      inScreenLayout(
        <ClientsListPresenter
          clients={makeTrainerClients()}
          activeCount={5}
          searchQuery=""
          onSearchChange={noop}
          filter="all"
          onFilterChange={noop}
          isLoading={false}
          isRefreshing={false}
          error={null}
          onRefresh={noop}
          onInvite={noop}
          onOpenClient={noop}
          onSwitchToAthlete={noop}
          now={FIXED_NOW}
        />,
      ),
    );
    expectOneVisibleGlow(view, "coach");
  });
});
