import { fireEvent, renderWithTheme } from "../../../../__tests__/test-utils";
import { coachInitials } from "../coaching/coachingKit";
import { CoachTabPresenter } from "../CoachTabPresenter";
import {
  NOTHING_SHARED,
  SHARING_AREA_ROWS,
  SLEEP_AREA_ENABLED,
  sharingAreaRows,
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
  it("lists the areas as tickable rows, none ticked to start; Sleep hidden until sign-off (PER-212)", () => {
    const {
      getByText,
      getAllByTestId,
      queryAllByTestId,
      getByTestId,
      queryByTestId,
      queryByText,
    } = renderWithTheme(<InvitePreviewPresenter {...previewProps()} />);
    for (const row of sharingAreaRows()) {
      expect(getByText(row.label)).toBeTruthy();
      expect(
        getByTestId(`invite-preview-area-${row.area}`).props.accessibilityState
          ?.checked,
      ).toBe(false);
    }
    // PR B: Sleep and heart data waits for Brad's sign-off.
    expect(SLEEP_AREA_ENABLED).toBe(false);
    expect(queryByTestId("invite-preview-area-sleep")).toBeNull();
    expect(queryByText("Sleep and heart data")).toBeNull();
    // Five area boxes plus the "I agree" box, all unticked.
    expect(getAllByTestId("checkbox-off")).toHaveLength(6);
    expect(queryAllByTestId("checkbox-on")).toHaveLength(0);
    expect(getByText("Accept and start")).toBeTruthy();
    expect(getByText("Not now")).toBeTruthy();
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
