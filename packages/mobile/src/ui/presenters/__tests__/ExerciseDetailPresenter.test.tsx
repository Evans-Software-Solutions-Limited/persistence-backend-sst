import { fireEvent } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import type { Exercise } from "@/domain/models/exercise";
import { ExerciseDetailPresenter } from "@/ui/presenters/ExerciseDetailPresenter";
import { renderWithTheme, settle } from "../../../../__tests__/test-utils";

const exercise: Exercise = {
  id: "ex-1",
  name: "Incline Bench Press",
  description: "A chest builder",
  instructions: "Set the bench to 30 degrees",
  category: "strength",
  difficulty: "advanced",
  primaryMuscleGroups: ["chest"],
  secondaryMuscleGroups: ["triceps"],
  equipment: ["barbell"],
  primaryMuscleGroupLabels: ["Chest"],
  secondaryMuscleGroupLabels: ["Triceps", ""],
  equipmentLabels: ["Barbell"],
  videoUrl: null,
  thumbnailUrl: null,
  isCustom: true,
  createdBy: "user-1",
};

const CARDS = [
  {
    key: "max_weight",
    label: "Heaviest weight",
    meaning: "The most you've lifted in any set",
    value: "120",
    unit: "kg",
    date: "1 Sep 2026",
    isEstimate: false,
  },
];

function setup(
  overrides: Partial<React.ComponentProps<typeof ExerciseDetailPresenter>> = {},
) {
  const props = {
    exercise,
    isLoading: false,
    error: null,
    isOwner: true,
    onClose: jest.fn(),
    onEdit: jest.fn(),
    onOpenVideo: jest.fn(),
    onRetry: jest.fn(),
    records: [],
    recordsStatus: "ready" as const,
    isFocused: true,
    onViewHistory: jest.fn(),
    ...overrides,
  };
  return { props, ...renderWithTheme(<ExerciseDetailPresenter {...props} />) };
}

const getByNameNode = () => setup().getByTestId("exercise-detail-name");

describe("ExerciseDetailPresenter", () => {
  it("renders the name, level, description, sections and instructions", () => {
    const { getByText, getByTestId } = setup();
    expect(getByText("Incline Bench Press")).toBeTruthy();
    expect(getByText("Advanced")).toBeTruthy();
    expect(getByText("A chest builder")).toBeTruthy();
    expect(getByTestId("exercise-detail-primary")).toBeTruthy();
    expect(getByTestId("exercise-detail-secondary")).toBeTruthy();
    expect(getByTestId("exercise-detail-equipment")).toBeTruthy();
    // The unresolved muscle is left out rather than shown blank.
    expect(getByText("Triceps")).toBeTruthy();
    expect(getByText("Set the bench to 30 degrees")).toBeTruthy();
  });

  it("shows the Edit button only for the owner", () => {
    const { queryByTestId } = setup({ isOwner: true });
    expect(queryByTestId("exercise-detail-edit")).toBeTruthy();
  });

  it("hides the Edit button for non-owners", () => {
    const { queryByTestId } = setup({ isOwner: false });
    expect(queryByTestId("exercise-detail-edit")).toBeNull();
  });

  it("fires onEdit / onClose from the header actions", () => {
    const { props, getByTestId, getByLabelText } = setup();
    fireEvent.press(getByTestId("exercise-detail-edit"));
    expect(props.onEdit).toHaveBeenCalled();
    fireEvent.press(getByLabelText("Back"));
    expect(props.onClose).toHaveBeenCalled();
  });

  it("shows the photo inline when the exercise has one", () => {
    const withPhoto = setup({
      exercise: { ...exercise, thumbnailUrl: "https://x/y.png" },
    });
    expect(withPhoto.getByTestId("exercise-detail-photo")).toBeTruthy();
    expect(withPhoto.queryByTestId("exercise-detail-media-empty")).toBeNull();
    expect(withPhoto.queryByTestId("exercise-detail-video")).toBeNull();
  });

  it("shows a quiet empty state when there is no demonstration", () => {
    const noMedia = setup();
    expect(noMedia.getByTestId("exercise-detail-media-empty")).toBeTruthy();
    expect(
      noMedia.getByText("No demonstration for this exercise yet."),
    ).toBeTruthy();
    expect(noMedia.queryByTestId("exercise-detail-photo")).toBeNull();
    expect(noMedia.queryByTestId("exercise-detail-video")).toBeNull();
  });

  it("plays a GIF stored as the video inline rather than as a link", () => {
    const { getByTestId, queryByTestId } = setup({
      exercise: { ...exercise, videoUrl: "https://cdn.test/demo.gif" },
    });
    expect(getByTestId("exercise-detail-photo").props.source).toEqual({
      uri: "https://cdn.test/demo.gif",
    });
    expect(queryByTestId("exercise-detail-video")).toBeNull();
  });

  it("opens the exercise demonstration when a video is available", () => {
    const onOpenVideo = jest.fn();
    const { getByTestId, getByText, queryByTestId } = setup({
      exercise: { ...exercise, videoUrl: "https://example.com/demo" },
      onOpenVideo,
    });
    expect(getByText("Watch demonstration")).toBeTruthy();
    expect(queryByTestId("exercise-detail-media-empty")).toBeNull();
    fireEvent.press(getByTestId("exercise-detail-video"));
    expect(onOpenVideo).toHaveBeenCalledTimes(1);
  });

  it("puts a play badge over the photo when there is also a video", () => {
    const onOpenVideo = jest.fn();
    const { getByTestId, queryByText } = setup({
      exercise: {
        ...exercise,
        thumbnailUrl: "https://x/y.png",
        videoUrl: "https://example.com/demo",
      },
      onOpenVideo,
    });
    expect(getByTestId("exercise-detail-photo")).toBeTruthy();
    expect(queryByText("Watch demonstration")).toBeNull();
    fireEvent.press(getByTestId("exercise-detail-video"));
    expect(onOpenVideo).toHaveBeenCalledTimes(1);
  });

  it("puts the page in Brad's order: name, demo, records, history, then text", async () => {
    const { toJSON } = setup({ records: CARDS });
    await settle();
    const page = JSON.stringify(toJSON());
    const order = [
      "exercise-detail-name",
      "exercise-detail-media-empty",
      "exercise-records-max_weight",
      "exercise-detail-history",
      "A chest builder",
      "Set the bench to 30 degrees",
      "exercise-detail-primary",
      "exercise-detail-secondary",
      "exercise-detail-equipment",
    ].map((mark) => page.indexOf(mark));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("lets a long name wrap", () => {
    const name = getByNameNode();
    expect(name.props.numberOfLines).toBeUndefined();
  });

  it("keeps the demonstration the same size with or without media", () => {
    const flat = (node: { props: { style?: unknown } }) =>
      StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
    const empty = setup().getByTestId("exercise-detail-media-empty");
    const photo = setup({
      exercise: { ...exercise, thumbnailUrl: "https://x/y.png" },
    }).getByTestId("exercise-detail-photo");
    for (const node of [empty, photo])
      expect(flat(node)).toMatchObject({ width: "100%", aspectRatio: 16 / 9 });
  });

  it("shows the records without repeating the exercise or saying New PR", async () => {
    const { getByText, getAllByText, queryByText } = setup({ records: CARDS });
    await settle();
    expect(getByText("Heaviest weight")).toBeTruthy();
    expect(getByText("The most you've lifted in any set")).toBeTruthy();
    expect(getAllByText("Incline Bench Press")).toHaveLength(1);
    expect(queryByText(/new pr/i)).toBeNull();
  });

  it("says so in one line when there are no records, and still links to history", () => {
    const { props, getByText, getByTestId, queryByTestId } = setup();
    expect(getByText(/^No records yet\./)).toBeTruthy();
    expect(queryByTestId("exercise-records")).toBeNull();
    const link = getByTestId("exercise-detail-history");
    expect(StyleSheet.flatten(link.props.style).minHeight).toBe(44);
    fireEvent.press(link);
    expect(props.onViewHistory).toHaveBeenCalledTimes(1);
  });

  it("doesn't claim there are no records before it knows", () => {
    const loading = setup({ recordsStatus: "loading" });
    expect(loading.getByTestId("exercise-records-loading")).toBeTruthy();
    expect(loading.queryByTestId("exercise-records-none")).toBeNull();
    const failed = setup({ recordsStatus: "error" });
    expect(failed.getByText("Couldn't load your records.")).toBeTruthy();
  });

  it("omits empty sections (no resolved labels, no description/instructions)", () => {
    const { queryByTestId, queryByText } = setup({
      exercise: {
        ...exercise,
        description: null,
        instructions: null,
        primaryMuscleGroupLabels: [],
        secondaryMuscleGroupLabels: ["", ""],
        equipmentLabels: undefined,
      },
    });
    expect(queryByTestId("exercise-detail-primary")).toBeNull();
    expect(queryByTestId("exercise-detail-secondary")).toBeNull();
    expect(queryByTestId("exercise-detail-equipment")).toBeNull();
    expect(queryByText("DESCRIPTION")).toBeNull();
    expect(queryByText("INSTRUCTIONS")).toBeNull();
  });

  it("renders the loading state when loading with no exercise", () => {
    const { getByTestId } = setup({ exercise: null, isLoading: true });
    expect(getByTestId("exercise-detail-loading")).toBeTruthy();
  });

  it("renders the error state with a retry that fires onRetry", () => {
    const { props, getByTestId } = setup({
      exercise: null,
      error: { kind: "api", code: "server", message: "Network down" },
    });
    expect(getByTestId("exercise-detail-error")).toBeTruthy();
    fireEvent.press(getByTestId("exercise-detail-retry"));
    expect(props.onRetry).toHaveBeenCalled();
  });

  it("renders the not-found empty state when there's no exercise, error or load", () => {
    const { getByTestId } = setup({ exercise: null });
    expect(getByTestId("exercise-detail-empty")).toBeTruthy();
  });
});
