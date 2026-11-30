import type { ComponentType } from "react";
import { useParams } from "react-router";

/**
 * Remount a builder for each item (PER-152): a route change that only swaps
 * `:workoutId` or `:programId` would otherwise keep the first one's edits.
 */
export function PerParam({
  name,
  screen: Screen,
}: {
  name: string;
  screen: ComponentType;
}) {
  const params = useParams();
  return <Screen key={params[name]} />;
}
