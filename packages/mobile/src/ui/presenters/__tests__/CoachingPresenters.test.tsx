import { StyleSheet, View as RNView } from "react-native";
import { fireEvent, renderWithTheme } from "../../../../__tests__/test-utils";
import { coachInitials } from "../coaching/coachingKit";
import { CoachTabPresenter } from "../CoachTabPresenter";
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

  it("PER-170: C2e plan rows, each opening its own place", () => {
    const onOpenProgramme = jest.fn();
    const onOpenMealPlan = jest.fn();
    const { getByText, getByTestId, queryByTestId } = renderWithTheme(
      <CoachTabPresenter
        {...base}
        coaches={[ELLIE]}
        selected={ELLIE}
        isLoading={false}
        plan={{
          programme: {
            title: "Lean bulk · Upper / Lower",
            meta: "Week 6 of 12 · Next: Upper B",
          },
          mealPlan: {
            title: "Training day meals",
            meta: "2,500 kcal · 180 g protein",
          },
          note: null,
        }}
        onOpenProgramme={onOpenProgramme}
        onOpenMealPlan={onOpenMealPlan}
      />,
    );
    expect(getByText("Your plan from Ellie")).toBeTruthy();
    expect(getByText("Week 6 of 12 · Next: Upper B")).toBeTruthy();
    expect(getByText("2,500 kcal · 180 g protein")).toBeTruthy();
    expect(queryByTestId("coach-tab-plan-note")).toBeNull();
    fireEvent.press(getByTestId("coach-tab-plan-programme"));
    expect(onOpenProgramme).toHaveBeenCalledTimes(1);
    expect(onOpenMealPlan).not.toHaveBeenCalled();
    fireEvent.press(getByTestId("coach-tab-plan-mealPlan"));
    expect(onOpenMealPlan).toHaveBeenCalledTimes(1);
  });

  it("PER-170: just the note when no row shows; no plan hides the section", () => {
    const withNote = renderWithTheme(
      <CoachTabPresenter
        {...base}
        coaches={[ELLIE]}
        selected={ELLIE}
        isLoading={false}
        plan={{
          programme: null,
          mealPlan: null,
          note: "No programme or meal plan from Ellie yet.",
        }}
      />,
    );
    expect(
      withNote.getByText("No programme or meal plan from Ellie yet."),
    ).toBeTruthy();
    expect(withNote.queryByTestId("coach-tab-plan-programme")).toBeNull();
    const none = renderWithTheme(
      <CoachTabPresenter
        {...base}
        coaches={[ELLIE]}
        selected={ELLIE}
        isLoading={false}
      />,
    );
    expect(none.queryByTestId("coach-tab-plan")).toBeNull();
    expect(none.queryByText(/In development/)).toBeNull();
  });
});

describe("CoachTabPresenter — PER-180 (C2e / C10p)", () => {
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

  const flat = (style: unknown): Record<string, unknown> =>
    (StyleSheet.flatten(style as never) ?? {}) as Record<string, unknown>;

  it("orders the tab as the canvas: header, To fill in, message, Done, then sessions, training, plan, resources, sharing", () => {
    const ORDER = [
      "coach-tab-header",
      "slot-to-fill",
      "slot-message",
      "slot-done",
      "slot-sessions",
      "slot-training",
      "coach-tab-plan",
      "coach-tab-resources",
      "slot-sharing",
    ];
    const utils = renderWithTheme(
      <CoachTabPresenter
        {...props}
        forms={<RNView testID="slot-to-fill" />}
        messages={<RNView testID="slot-message" />}
        formsDone={<RNView testID="slot-done" />}
        sessions={<RNView testID="slot-sessions" />}
        training={<RNView testID="slot-training" />}
        plan={{ programme: null, mealPlan: null, note: "Nothing yet." }}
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

  it("the Message button is C2e's neutral .ibtn, not violet", () => {
    const onMessage = jest.fn();
    const utils = renderWithTheme(
      <CoachTabPresenter {...props} onMessage={onMessage} />,
    );
    const style = flat(
      utils.getByTestId("coach-tab-message-button").props.style,
    );
    expect(style.backgroundColor).toBe("rgba(255,255,255,0.06)");
    expect(style.borderColor ?? style.borderTopColor).toBe(
      "rgba(255,255,255,0.08)",
    );
    fireEvent.press(utils.getByLabelText("Message Ellie"));
    expect(onMessage).toHaveBeenCalledTimes(1);
    const hidden = renderWithTheme(
      <CoachTabPresenter {...props} onMessage={null} />,
    );
    expect(hidden.queryByTestId("coach-tab-message")).toBeNull();
  });

  it("Resources: the eyebrow takes the row and the count sits at the right", () => {
    const utils = renderWithTheme(
      <CoachTabPresenter
        {...props}
        resources={[
          {
            assignmentId: "a1",
            resourceId: "r1",
            kind: "link",
            title: "Squat depth: what I look for",
            url: "https://example.com/squat",
            urlExpiresAt: null,
            mime: null,
            bytes: null,
            coach: { id: "t-ellie", name: "Ellie Hart", avatarUrl: null },
            assignedAt: "2026-11-01T00:00:00Z",
            openedAt: null,
          },
        ]}
        onOpenResource={jest.fn()}
      />,
    );
    expect(utils.getByTestId("coach-tab-resources-count")).toBeTruthy();
    // The eyebrow sits in a growing wrapper, so the count goes to the edge.
    const wrapper = utils.getByTestId("coach-tab-resources-eyebrow");
    const style = flat(wrapper.props.style);
    expect(style.flexGrow ?? style.flex).toBe(1);
  });

  it("Resources with no open handler: a tap does nothing, and no count while empty", () => {
    const utils = renderWithTheme(
      <CoachTabPresenter
        {...props}
        resources={[
          {
            assignmentId: "a1",
            resourceId: "r1",
            kind: "link",
            title: "Squat depth",
            url: "https://example.com/squat",
            urlExpiresAt: null,
            mime: null,
            bytes: null,
            coach: { id: "t-ellie", name: "Ellie Hart", avatarUrl: null },
            assignedAt: "2026-11-01T00:00:00Z",
            openedAt: null,
          },
        ]}
      />,
    );
    expect(() =>
      fireEvent.press(utils.getByTestId("coach-tab-resource-a1")),
    ).not.toThrow();
    const empty = renderWithTheme(
      <CoachTabPresenter {...props} resources={[]} />,
    );
    expect(empty.queryByTestId("coach-tab-resources-count")).toBeNull();
    expect(empty.getByTestId("coach-tab-resources-empty")).toBeTruthy();
  });
});
