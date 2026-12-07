import { useCoachLibraryTab } from "@/state/coach-library-tab";

const reset = () =>
  useCoachLibraryTab.setState({
    segment: "forms",
    query: "",
    resourcesQuery: "",
  });

describe("useCoachLibraryTab (PER-198 search state)", () => {
  beforeEach(reset);

  it("setSegment picks the segment and leaves the search, even for the same segment", () => {
    const s = useCoachLibraryTab.getState();
    s.setQuery("push");
    s.setSegment("forms");
    expect(useCoachLibraryTab.getState()).toMatchObject({
      segment: "forms",
      query: "",
      resourcesQuery: "",
    });
  });

  it("openResource opens Resources searched for that title, and closes the search", () => {
    const s = useCoachLibraryTab.getState();
    s.setQuery("warm");
    s.openResource("Upper warm-up");
    expect(useCoachLibraryTab.getState()).toMatchObject({
      segment: "resources",
      query: "",
      resourcesQuery: "Upper warm-up",
    });
  });

  it("starting a new search drops the resource title; a blank query keeps it", () => {
    const s = useCoachLibraryTab.getState();
    s.openResource("Upper warm-up");
    s.setQuery("  ");
    expect(useCoachLibraryTab.getState().resourcesQuery).toBe("Upper warm-up");
    s.setQuery("list");
    expect(useCoachLibraryTab.getState()).toMatchObject({
      query: "list",
      resourcesQuery: "",
    });
  });

  it("setSegment drops the resource title too", () => {
    const s = useCoachLibraryTab.getState();
    s.openResource("Upper warm-up");
    s.setSegment("resources");
    expect(useCoachLibraryTab.getState().resourcesQuery).toBe("");
  });

  it("reset goes back to a fresh Library: Forms, no search, no resource title", () => {
    const s = useCoachLibraryTab.getState();
    s.openResource("Mobility guide");
    s.setQuery("Smith");
    useCoachLibraryTab.getState().reset();
    expect(useCoachLibraryTab.getState()).toMatchObject({
      segment: "forms",
      query: "",
      resourcesQuery: "",
    });
  });
});
