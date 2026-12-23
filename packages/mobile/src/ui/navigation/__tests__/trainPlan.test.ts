import { useTrainSegment } from "@/ui/hooks/useTrainSegment";
import { trainPlanRoute } from "../trainPlan";

beforeEach(() =>
  useTrainSegment.setState({ segment: "Gyms", pendingSegment: null }),
);

it("puts Train on Plan, live and for its next focus", () => {
  expect(trainPlanRoute()).toBe("/(app)/(tabs)/train");
  expect(useTrainSegment.getState()).toMatchObject({
    segment: "Training",
    pendingSegment: "Training",
  });
});

it("names a coach and a session, each link its own navigation", () => {
  jest.spyOn(Date, "now").mockReturnValue(7);
  expect(trainPlanRoute({ coachId: "rel 1", sessionId: "s&1" })).toBe(
    "/(app)/(tabs)/train?coachId=rel%201&sessionId=s%261&nav=7",
  );
  jest.restoreAllMocks();
});
