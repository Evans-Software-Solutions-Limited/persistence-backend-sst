import {
  ClientPhotosTabPresenter,
  type ClientPhotosTabState,
  type PhotoSetRowView,
} from "../ClientPhotosTabPresenter";
import { CoachPhotoTile, CompareStripRow } from "../kit";
import {
  darkColoursIn,
  renderInLight,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";

const noop = () => undefined;
const set = (id: string): PhotoSetRowView => ({
  id,
  dateLabel: "12 Dec",
  photos: [{ pose: "Front", photo: null }],
});

const tab = (state: ClientPhotosTabState) => (
  <ClientPhotosTabPresenter
    state={state}
    clientFirst="Sam"
    latest={set("latest")}
    rows={[set("a")]}
    offline
    onCompare={noop}
    onOpenLatest={noop}
    onOpenSet={noop}
    onRetry={noop}
  />
);

describe("coach photos in light", () => {
  it.each(["ready", "error", "loading"] as const)(
    "the %s tab draws no dark-only colour",
    (state) => {
      expect(darkColoursIn(renderInLight(tab(state)))).toEqual([]);
    },
  );

  it("draws the compare strip with no dark-only colour", () => {
    const strip = {
      weight: { from: "82", to: "80" },
      weightUnit: "kg" as const,
      bodyFat: { from: "18", to: "16" },
      apart: { value: "6", unit: "wk" },
    };
    expect(
      darkColoursIn(renderInLight(<CompareStripRow strip={strip} />)),
    ).toEqual([]);
  });

  it("keeps the dark placeholder gradient", () => {
    const v = renderWithTheme(
      <CoachPhotoTile photo={null} label="Front" height={90} radius={12} />,
    );
    const drawn = JSON.stringify(v.toJSON());
    expect(drawn).toContain("#2D3243");
    expect(drawn).toContain("#1A1D29");
  });
});
