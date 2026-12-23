import {
  backToEnglish,
  leftAfterGerman,
} from "../../../../__tests__/coachLeftInEnglish";
import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  TrainerProgressPresenter,
  type TrainerProgressProps,
} from "../TrainerProgressPresenter";

function render(over: Partial<TrainerProgressProps> = {}) {
  const props: TrainerProgressProps = {
    trainer: null,
    pendingRequestCount: 0,
    myPendingCoachRequests: [],
    onOpenRequests: jest.fn(),
    onOpenAcceptInvite: jest.fn(),
    ...over,
  };
  return { props, ...renderWithTheme(<TrainerProgressPresenter {...props} />) };
}

describe("TrainerProgressPresenter", () => {
  it("renders the active trainer with a 'since' caption", () => {
    const { getByTestId, getByText } = render({
      trainer: {
        name: "Coach Carter",
        role: "personal_trainer",
        since: "2026-03-15T00:00:00.000Z",
      },
    });
    expect(getByTestId("you-trainer-active")).toBeTruthy();
    expect(getByText("Coach Carter")).toBeTruthy();
    expect(getByText("Personal Trainer · since Mar 2026")).toBeTruthy();
  });

  it("falls back to just the role label when there is no since date", () => {
    const { getByText } = render({
      trainer: { name: "Dr. Lee", role: "physiotherapist", since: null },
    });
    expect(getByText("Physiotherapist")).toBeTruthy();
  });

  it("shows a singular pending prompt and fires onOpenRequests", () => {
    const { props, getByTestId, getByText } = render({
      pendingRequestCount: 1,
    });
    expect(getByTestId("you-trainer-pending")).toBeTruthy();
    expect(getByText("1 pending request")).toBeTruthy();
    fireEvent.press(getByTestId("you-trainer-review"));
    expect(props.onOpenRequests).toHaveBeenCalled();
  });

  it("pluralises the pending prompt", () => {
    const { getByText } = render({ pendingRequestCount: 3 });
    expect(getByText("3 pending requests")).toBeTruthy();
  });

  it("renders both the prompt and the active card together", () => {
    const { getByTestId } = render({
      pendingRequestCount: 2,
      trainer: { name: "Coach", role: "admin", since: null },
    });
    expect(getByTestId("you-trainer-pending")).toBeTruthy();
    expect(getByTestId("you-trainer-active")).toBeTruthy();
  });

  it("always renders the 'Have a coach's code?' entry, even with no trainer and no pending", () => {
    const { getByTestId, getByText } = render();
    expect(getByTestId("you-accept-invite-entry")).toBeTruthy();
    expect(getByText("Have a coach's code?")).toBeTruthy();
  });

  it("fires onOpenAcceptInvite from the entry button", () => {
    const { props, getByTestId } = render();
    fireEvent.press(getByTestId("you-accept-invite-button"));
    expect(props.onOpenAcceptInvite).toHaveBeenCalledTimes(1);
  });

  it("shows an awaiting-acceptance line per client-initiated pending", () => {
    const { getByTestId, getByText } = render({
      myPendingCoachRequests: [
        { relationshipId: "rel-1", trainerName: "Coach Carter" },
        { relationshipId: "rel-2", trainerName: "Dr. Lee" },
      ],
    });
    expect(getByTestId("you-pending-coach-request-rel-1")).toBeTruthy();
    expect(
      getByText("Request sent to Coach Carter — awaiting acceptance"),
    ).toBeTruthy();
    expect(getByTestId("you-pending-coach-request-rel-2")).toBeTruthy();
    expect(
      getByText("Request sent to Dr. Lee — awaiting acceptance"),
    ).toBeTruthy();
  });

  it("omits the awaiting-acceptance lines when there are none", () => {
    const { queryByTestId } = render({ myPendingCoachRequests: [] });
    expect(queryByTestId(/you-pending-coach-request-/)).toBeNull();
  });
});

describe("TrainerProgressPresenter in German (PER-246)", () => {
  afterEach(backToEnglish);

  it("the coach, the requests and the code card follow the language", () => {
    const active = render({
      trainer: {
        name: "Coach Carter",
        role: "personal_trainer",
        since: "2026-03-15T00:00:00.000Z",
      },
      pendingRequestCount: 2,
    });
    expect(leftAfterGerman(active, ["Coach Carter"])).toEqual([]);
    expect(active.getByText("Personal Trainer · seit März 2026")).toBeTruthy();
    expect(active.getByText("2 offene Anfragen")).toBeTruthy();
    active.unmount();
    backToEnglish();
    const none = render({ pendingRequestCount: 1 });
    expect(leftAfterGerman(none)).toEqual([]);
    expect(none.getByText("1 offene Anfrage")).toBeTruthy();
    expect(none.getByText("Code eingeben")).toBeTruthy();
    none.unmount();
    // No readable date: the role alone, for each role.
    for (const [role, german] of [
      ["physiotherapist", "Physiotherapeut"],
      ["admin", "Coach"],
      [null, "Trainer"],
    ] as const) {
      const v = render({ trainer: { name: "Jo", role, since: "?" } });
      expect(v.getByText(german)).toBeTruthy();
      v.unmount();
    }
  });
});
