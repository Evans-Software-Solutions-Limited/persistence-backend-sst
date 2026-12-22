import { View as RNView } from "react-native";
import { fireEvent, renderWithTheme } from "../../../../__tests__/test-utils";
import { coachInitials } from "../coaching/coachingKit";
import { CoachTabPresenter, PlanNote } from "../CoachTabPresenter";
import {
  NOTHING_SHARED,
  SHARING_AREA_ROWS,
  SLEEP_AREA_ENABLED,
  sharingAreaRows,
  withEveryArea,
} from "@/domain/models/sharingAreas";
import { SharingAreaRows } from "../coaching/SharingAreaRows";
import {
  InvitePreviewPresenter,
  type InvitePreviewPresenterProps,
} from "../InvitePreviewPresenter";

describe("coachInitials", () => {
  it("first and last initials, upper case, at most two", () => {
    expect(coachInitials("Ellie Hart")).toBe("EH");
    expect(coachInitials("ellie may hart")).toBe("EH");
    expect(coachInitials("Cher")).toBe("C");
    expect(coachInitials("  ")).toBe("");
  });
});

function previewProps(
  over: Partial<InvitePreviewPresenterProps> = {},
): InvitePreviewPresenterProps {
  return {
    coachName: "Ellie Hart",
    coachFirstName: "Ellie",
    initials: "EH",
    readyLine: "2 forms · calorie target",
    agreed: false,
    areas: { ...NOTHING_SHARED },
    onToggleArea: jest.fn(),
    onToggleAllAreas: jest.fn(),
    isSubmitting: false,
    isOffline: false,
    isExpired: false,
    errorMessage: "",
    onToggleAgree: jest.fn(),
    onAccept: jest.fn(),
    onCancel: jest.fn(),
    onOpenPrivacyPolicy: jest.fn(),
    ...over,
  };
}

describe("InvitePreviewPresenter (C11j)", () => {
  it("lists all six areas as tickable rows, Sleep included, none ticked to start (PER-239 PR 2)", () => {
    const {
      getByText,
      getAllByTestId,
      queryAllByTestId,
      getByTestId,
      queryByTestId,
    } = renderWithTheme(<InvitePreviewPresenter {...previewProps()} />);
    for (const row of sharingAreaRows()) {
      expect(getByText(row.label)).toBeTruthy();
      expect(
        getByTestId(`invite-preview-area-${row.area}`).props.accessibilityState
          ?.checked,
      ).toBe(false);
    }
    // PER-239 PR 2: Sleep and heart data is released, unticked to start, and
    // its help line shows only once ticked.
    expect(SLEEP_AREA_ENABLED).toBe(true);
    expect(sharingAreaRows()).toHaveLength(6);
    expect(getByText("Sleep and heart data")).toBeTruthy();
    expect(queryByTestId("invite-preview-sleep-help")).toBeNull();
    // The signed-off line under the rows.
    expect(getByTestId("invite-preview-areas-note").props.children).toBe(
      "Ellie sees only what's ticked. Sleep, heart and body data is health data: we share it only with your consent, and you can change this any time on your Coach tab.",
    );
    // "Share everything", six area boxes and the "I agree" box, all unticked.
    expect(getAllByTestId("checkbox-off")).toHaveLength(8);
    expect(queryAllByTestId("checkbox-on")).toHaveLength(0);
    expect(getByText("Accept and start")).toBeTruthy();
    // Leave coach is at the bottom of their page in Train › Plan.
    expect(getByText("You can leave any time from Train › Plan.")).toBeTruthy();
    expect(getByText("Not now")).toBeTruthy();
  });

  it("Share everything sits on top: ticks every area, reflects all-ticked, and clears them", () => {
    const props = previewProps();
    const v = renderWithTheme(<InvitePreviewPresenter {...props} />);
    const all = () => v.getByTestId("invite-preview-area-all");
    expect(all().props.accessibilityLabel).toBe("Share everything");
    expect(all().props.accessibilityState?.checked).toBe(false);
    fireEvent.press(all());
    expect(props.onToggleAllAreas).toHaveBeenCalledWith(true);
    v.unmount();

    // Every row ticked (ticked one by one): it reads as on, and turns them off.
    const every = withEveryArea(NOTHING_SHARED, true);
    const on = previewProps({ areas: every });
    const w = renderWithTheme(<InvitePreviewPresenter {...on} />);
    expect(
      w.getByTestId("invite-preview-area-all").props.accessibilityState
        ?.checked,
    ).toBe(true);
    fireEvent.press(w.getByTestId("invite-preview-area-all"));
    expect(on.onToggleAllAreas).toHaveBeenCalledWith(false);
    w.unmount();

    // One row off: not everything.
    const most = previewProps({ areas: { ...every, photos: false } });
    const x = renderWithTheme(<InvitePreviewPresenter {...most} />);
    expect(
      x.getByTestId("invite-preview-area-all").props.accessibilityState
        ?.checked,
    ).toBe(false);
  });

  it("raises an area toggle and shows the ticked areas", () => {
    const props = previewProps({
      areas: { ...NOTHING_SHARED, photos: true, food: true },
    });
    const { getByTestId, getAllByTestId } = renderWithTheme(
      <InvitePreviewPresenter {...props} />,
    );
    fireEvent.press(getByTestId("invite-preview-area-photos"));
    expect(props.onToggleArea).toHaveBeenCalledWith("photos");
    expect(
      getByTestId("invite-preview-area-photos").props.accessibilityState
        ?.checked,
    ).toBe(true);
    expect(getAllByTestId("checkbox-on")).toHaveLength(2);
  });

  it("SharingAreaRows shows all six rows, Sleep included, once Sleep is released", () => {
    const onToggle = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SharingAreaRows
        areas={{ ...NOTHING_SHARED, sleep: true }}
        onToggle={onToggle}
        testIDPrefix="rows"
        coachFirstName="Ellie"
        showSleep
      />,
    );
    for (const row of SHARING_AREA_ROWS) {
      expect(getByTestId(`rows-area-${row.area}`)).toBeTruthy();
    }
    expect(SHARING_AREA_ROWS).toHaveLength(6);
    expect(sharingAreaRows(true)).toHaveLength(6);
    expect(sharingAreaRows(false).map((r) => r.area)).not.toContain("sleep");
    fireEvent.press(getByTestId("rows-area-sleep"));
    expect(onToggle).toHaveBeenCalledWith("sleep");
    expect(
      getByTestId("rows-area-sleep").props.accessibilityState?.checked,
    ).toBe(true);
    // PER-239 PR 2: the ticked Sleep row names the coach in its help line.
    expect(getByTestId("rows-sleep-help").props.children).toBe(
      "Ellie sees how long you slept each night, and your resting heart rate, for the last four weeks.",
    );
  });

  it("SharingAreaRows hides the Sleep help line when Sleep is unticked, and the row when released off", () => {
    const { queryByTestId, rerender } = renderWithTheme(
      <SharingAreaRows
        areas={{ ...NOTHING_SHARED }}
        onToggle={jest.fn()}
        testIDPrefix="rows"
        coachFirstName="Ellie"
      />,
    );
    expect(queryByTestId("rows-area-sleep")).toBeTruthy();
    expect(queryByTestId("rows-sleep-help")).toBeNull();
    rerender(
      <SharingAreaRows
        areas={{ ...NOTHING_SHARED, sleep: true }}
        onToggle={jest.fn()}
        testIDPrefix="rows"
        coachFirstName="Ellie"
        showSleep={false}
      />,
    );
    expect(queryByTestId("rows-area-sleep")).toBeNull();
    expect(queryByTestId("rows-sleep-help")).toBeNull();
  });

  it("while accepting, the area rows are locked", () => {
    const props = previewProps({ agreed: true, isSubmitting: true });
    const { getByTestId } = renderWithTheme(
      <InvitePreviewPresenter {...props} />,
    );
    fireEvent.press(getByTestId("invite-preview-area-food"));
    expect(props.onToggleArea).not.toHaveBeenCalled();
  });

  it("raises the tick; Accept only once ticked", () => {
    const props = previewProps();
    const { getByTestId, rerender } = renderWithTheme(
      <InvitePreviewPresenter {...props} />,
    );
    fireEvent.press(getByTestId("invite-preview-agree"));
    expect(props.onToggleAgree).toHaveBeenCalled();
    fireEvent.press(getByTestId("invite-preview-accept"));
    expect(props.onAccept).not.toHaveBeenCalled();

    rerender(<InvitePreviewPresenter {...props} agreed />);
    fireEvent.press(getByTestId("invite-preview-accept"));
    expect(props.onAccept).toHaveBeenCalledTimes(1);
  });

  it("while accepting, Accept is disabled and shows progress", () => {
    const { getByTestId, getByLabelText } = renderWithTheme(
      <InvitePreviewPresenter
        {...previewProps({ agreed: true, isSubmitting: true })}
      />,
    );
    expect(
      getByTestId("invite-preview-accept").props.accessibilityState?.disabled,
    ).toBe(true);
    expect(getByLabelText("Accepting")).toBeTruthy();
  });

  it("offline wins over expired and errors; then expired; then the error", () => {
    const offline = renderWithTheme(
      <InvitePreviewPresenter
        {...previewProps({
          isOffline: true,
          isExpired: true,
          errorMessage: "x",
        })}
      />,
    );
    expect(offline.getByTestId("invite-preview-offline")).toBeTruthy();
    expect(offline.queryByTestId("invite-preview-expired")).toBeNull();

    const expired = renderWithTheme(
      <InvitePreviewPresenter
        {...previewProps({ isExpired: true, errorMessage: "x" })}
      />,
    );
    expect(expired.getByTestId("invite-preview-expired")).toBeTruthy();
    expect(expired.queryByTestId("invite-preview-error")).toBeNull();

    const error = renderWithTheme(
      <InvitePreviewPresenter {...previewProps({ errorMessage: "Full." })} />,
    );
    expect(error.getByText("Full.")).toBeTruthy();
  });

  it("hides the ready section when nothing is set up", () => {
    const { queryByTestId } = renderWithTheme(
      <InvitePreviewPresenter {...previewProps({ readyLine: "" })} />,
    );
    expect(queryByTestId("invite-preview-ready")).toBeNull();
  });
});

describe("CoachTabPresenter", () => {
  const base = {
    coaches: [],
    selected: null,
    isRefreshing: false,
    onSelect: jest.fn(),
    onRefresh: jest.fn(),
    onLeave: jest.fn(),
    isLeaving: false,
  };

  it("before anything is cached: a loader, then nothing", () => {
    const loading = renderWithTheme(<CoachTabPresenter {...base} isLoading />);
    expect(loading.getByLabelText("Loading your coach")).toBeTruthy();
    const idle = renderWithTheme(
      <CoachTabPresenter {...base} isLoading={false} />,
    );
    expect(idle.getByTestId("coach-tab-loading")).toBeTruthy();
    expect(idle.queryByLabelText("Loading your coach")).toBeNull();
  });

  const ELLIE = {
    id: "rel-ellie",
    trainerId: "t-ellie",
    name: "Ellie Hart",
    firstName: "Ellie",
    initials: "EH",
    subtitle: "Coaching you since August",
  };

  it("PER-170: a line stands in for what couldn't be shown", () => {
    const show = (note: string | null) =>
      renderWithTheme(
        <CoachTabPresenter
          {...base}
          coaches={[ELLIE]}
          selected={ELLIE}
          isLoading={false}
          planNote={<PlanNote note={note} />}
        />,
      );
    const line = "No programme or meal plan from Ellie yet.";
    expect(show(line).getByText(line)).toBeTruthy();
    expect(show(null).queryByTestId("coach-tab-plan-note")).toBeNull();
  });
});

describe("CoachTabPresenter — order (PER-247, T1 to T3)", () => {
  const ELLIE = {
    id: "rel-ellie",
    trainerId: "t-ellie",
    name: "Ellie Hart",
    firstName: "Ellie",
    initials: "EH",
    subtitle: "Coaching you since August · Lean bulk",
  };
  const props = {
    coaches: [ELLIE],
    selected: ELLIE,
    isLoading: false,
    isRefreshing: false,
    onSelect: jest.fn(),
    onRefresh: jest.fn(),
    onLeave: jest.fn(),
    isLeaving: false,
  };

  /** Every testID in render order (depth first). */
  function testIdsInOrder(node: unknown): string[] {
    const out: string[] = [];
    const walk = (n: unknown): void => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) {
        n.forEach(walk);
        return;
      }
      const el = n as { props?: { testID?: string }; children?: unknown };
      if (el.props?.testID) out.push(el.props.testID);
      walk(el.children);
    };
    walk(node);
    return out;
  }

  it("orders the page as the canvas: coach, check-ins, sessions, training, resources, sharing, leave", () => {
    const ORDER = [
      "coach-tab-header",
      "slot-forms",
      "slot-sessions",
      "slot-note",
      "slot-training",
      "coach-tab-resources",
      "slot-sharing",
      "coach-tab-leave",
    ];
    const utils = renderWithTheme(
      <CoachTabPresenter
        {...props}
        forms={<RNView testID="slot-forms" />}
        sessions={<RNView testID="slot-sessions" />}
        planNote={<RNView testID="slot-note" />}
        training={<RNView testID="slot-training" />}
        resources={[]}
        onOpenResource={jest.fn()}
        sharing={<RNView testID="slot-sharing" />}
      />,
    );
    const order = testIdsInOrder(utils.toJSON()).filter((id) =>
      ORDER.includes(id),
    );
    expect(order).toEqual(ORDER);
  });

  it("shows the header subtitle it is given, programme included", () => {
    const utils = renderWithTheme(<CoachTabPresenter {...props} />);
    expect(
      utils.getByText("Coaching you since August · Lean bulk"),
    ).toBeTruthy();
  });

  it("Leave coach is a button, and can't be pressed while leaving", () => {
    const onLeave = jest.fn();
    const v = renderWithTheme(
      <CoachTabPresenter {...props} onLeave={onLeave} />,
    );
    fireEvent.press(v.getByRole("button", { name: "Leave coach" }));
    expect(onLeave).toHaveBeenCalledTimes(1);

    const busy = renderWithTheme(
      <CoachTabPresenter {...props} onLeave={onLeave} isLeaving />,
    );
    const button = busy.getByTestId("coach-tab-leave");
    expect(button.props.accessibilityState).toEqual({
      disabled: true,
      busy: true,
    });
    fireEvent.press(button);
    expect(onLeave).toHaveBeenCalledTimes(1);
  });
});
