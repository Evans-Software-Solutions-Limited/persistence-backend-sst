import type { CSSProperties, ReactNode } from "react";

export function Glyph({
  d,
  size = 20,
  color,
  width = 1.75,
  fill = "none",
}: {
  d: string;
  size?: number;
  color?: string;
  width?: number;
  fill?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill}
      stroke="currentColor"
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ color, flex: "none" }}
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

export function Screen({
  children,
  coach = false,
  style,
}: {
  children: ReactNode;
  coach?: boolean;
  style?: CSSProperties;
}) {
  return (
    <div className={`ds${coach ? " ds-coach" : ""}`} style={style}>
      {children}
    </div>
  );
}
