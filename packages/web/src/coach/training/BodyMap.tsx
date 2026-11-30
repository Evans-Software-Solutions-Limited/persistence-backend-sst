import { MAP_COLORS } from "./review";
import { useBodyPaths } from "./useBodyPaths";

/**
 * Front and back side by side (canvas C3 / C3.1 / C8), each region filled
 * from `fills` by its slug; the rest idle, the head a step darker. One label
 * covers both figures. The figure follows the client's profile sex.
 */
export function BodyMap({
  fills,
  gender,
  height,
  label,
}: {
  fills: Record<string, string>;
  gender: "male" | "female";
  /** Figure height in px; each figure is half as wide. */
  height: number;
  label: string;
}) {
  const paths = useBodyPaths();
  const width = height / 2;
  return (
    <div
      className="tr-map"
      role="img"
      aria-label={label}
      data-gender={gender}
      style={{ minHeight: height }}
    >
      {(["front", "back"] as const).map((side) => {
        const figure = paths?.[gender][side];
        return (
          <svg
            key={side}
            viewBox={figure?.viewBox ?? "0 0 724 1448"}
            width={width}
            height={height}
            aria-hidden="true"
            data-side={side}
          >
            {figure?.parts.map((part) =>
              part.d.map((d, i) => (
                <path
                  key={`${part.slug}-${i}`}
                  d={d}
                  data-slug={part.slug}
                  fill={
                    fills[part.slug] ??
                    (part.slug === "head" ? MAP_COLORS.head : MAP_COLORS.idle)
                  }
                  stroke={MAP_COLORS.stroke}
                  strokeWidth={3}
                />
              )),
            )}
          </svg>
        );
      })}
    </div>
  );
}
