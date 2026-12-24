import { AppState } from "react-native";
import { holdBackground, togetherAppState } from "../promptLifecycle";

let emit: (state: string) => void;
const removed = jest.fn();
beforeEach(() => {
  removed.mockClear();
  const callbacks = new Set<(state: never) => void>();
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, callback) => {
    callbacks.add(callback as never);
    return {
      remove: () => {
        removed();
        callbacks.delete(callback as never);
      },
    };
  });
  emit = (state) => callbacks.forEach((callback) => callback(state as never));
});
const listen = () => {
  const heard: string[] = [];
  const subscription = togetherAppState.addEventListener("change", (state) =>
    heard.push(state),
  );
  return { heard, remove: subscription.remove };
};

it("passes every event straight through when no prompt is open", () => {
  const { heard, remove } = listen();
  for (const state of ["inactive", "background", "active"]) emit(state);
  expect(heard).toEqual(["inactive", "background", "active"]);
  expect(togetherAppState.currentState).toBe(AppState.currentState);
  remove();
  expect(removed).toHaveBeenCalledTimes(1);
});
it("a prompt's own pause is never heard once the app is back", () => {
  const { heard, remove } = listen();
  const release = holdBackground();
  emit("background");
  emit("active");
  expect(release()).toBe(false);
  expect(heard).toEqual(["active"]);
  // The next background is a real one.
  emit("background");
  expect(heard).toEqual(["active", "background"]);
  remove();
});
it("an app still in the background when the prompt settles is told then, once", () => {
  const first = listen(),
    second = listen(),
    gone = listen();
  const release = holdBackground();
  emit("background");
  gone.remove();
  expect(first.heard).toEqual([]);
  expect(release()).toBe(true);
  expect(release()).toBe(false);
  expect(first.heard).toEqual(["background"]);
  expect(second.heard).toEqual(["background"]);
  expect(gone.heard).toEqual([]);
  first.remove();
  second.remove();
});
it("a prompt that never answered stops counting once a newer one opens", () => {
  const { heard, remove } = listen();
  const lost = holdBackground();
  const release = holdBackground();
  expect(release()).toBe(false);
  emit("background");
  expect(heard).toEqual(["background"]);
  expect(lost()).toBe(false);
  remove();
});
