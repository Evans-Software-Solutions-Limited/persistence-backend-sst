import { View } from "react-native";

import {
  darkColoursIn,
  renderInLight,
} from "../../../../../../__tests__/test-utils";
import type { ExerciseSet } from "@/domain/models/session";
import { SetLogger } from "../SetLogger";

const set: ExerciseSet = {
  id: "set-1",
  sessionExerciseId: "se-1",
  setNumber: 1,
  weightKg: 80,
  reps: 10,
  rpe: null,
  durationSeconds: null,
  distanceMeters: null,
  isCompleted: false,
  completedAt: null,
};

const props = {
  set,
  setNumber: 1,
  onChange: jest.fn(),
  onRemove: jest.fn(),
  onFillPrevious: jest.fn(),
};

describe("SetLogger in light", () => {
  it("has no dark colours in any sync state, with or without a previous set", () => {
    const view = renderInLight(
      <View>
        {(["saved", "sending", "notsent", "none"] as const).map((state) => (
          <SetLogger
            key={state}
            {...props}
            syncState={state}
            previous={{ weightKg: 70, reps: 8 }}
          />
        ))}
        <SetLogger {...props} previous={null} targetReps="8–10" />
      </View>,
    );
    expect(darkColoursIn(view)).toEqual([]);
  });
});
