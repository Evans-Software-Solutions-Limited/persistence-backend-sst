/** A `#RRGGBB` token at an opacity, as `rgba()` (canvas tints such as `primary 25%`). */
export function tint(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** The solid colour a see-through `rgba()`, such as a `wash`, makes on `base`. */
export function layered(base: string, veil: string): string {
  const under = parseInt(base.slice(1), 16);
  const [r = 0, g = 0, b = 0, a = 1] = (veil.match(/[\d.]+/g) ?? []).map(
    Number,
  );
  const mix = (top: number, shift: number) =>
    Math.round(top * a + ((under >> shift) & 255) * (1 - a));
  return `rgb(${mix(r, 16)},${mix(g, 8)},${mix(b, 0)})`;
}
