/**
 * The width kept for an exercise's number, so names line up under each other.
 * It grows with the phone's text size, or two digits would touch the name.
 */
export const numberColumn = (fontScale: number): number =>
  Math.max(28, Math.round(20 * fontScale));

/** From this text size a set's words and its boxes stop fitting on one line. */
export const STACK_FROM = 1.3;
