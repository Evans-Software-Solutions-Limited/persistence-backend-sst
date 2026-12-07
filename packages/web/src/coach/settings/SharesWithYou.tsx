import {
  NOT_SHARED,
  SHARE_ROWS,
  onlyTheyCanChange,
  type SharingAreas,
} from "../lib/sharing";

/**
 * C3.9a "Sam shares with you" (PER-225): Workouts, Food, Weight, Photos and
 * Sleep, each Shared or Not shared, with the "Set by Sam" pill. Read only:
 * the athlete sets it on their Coach tab (PER-212). It reads the `sharing`
 * the Client Detail read already carries, so it adds no request.
 */
export function SharesWithYou({
  clientFirst,
  sharing,
}: {
  clientFirst: string;
  sharing: SharingAreas;
}) {
  const title = `${clientFirst} shares with you`;
  return (
    <section aria-label={title} style={{ marginBottom: 16 }}>
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          gap: 8,
          marginBottom: 8,
        }}
      >
        <h2 className="eb" style={{ flex: 1, margin: 0 }}>
          {title}
        </h2>
        <span className="pl plC">Set by {clientFirst}</span>
      </div>
      <dl style={{ margin: 0 }}>
        {SHARE_ROWS.map((row) => {
          const on = sharing[row.area];
          return (
            <div
              key={row.area}
              data-area={row.area}
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                padding: "8px 0",
                borderBottom: "1px solid var(--line-3)",
                fontSize: 13,
              }}
            >
              <dt style={{ color: "var(--muted)" }}>{row.label}</dt>
              <dd
                className="mono"
                style={{
                  margin: 0,
                  fontWeight: 600,
                  textAlign: "right",
                  color: on ? "var(--green)" : "var(--muted)",
                }}
              >
                {on ? "Shared" : NOT_SHARED}
              </dd>
            </div>
          );
        })}
      </dl>
      <span
        style={{ fontSize: 11.5, lineHeight: "16px", color: "var(--muted)" }}
      >
        {onlyTheyCanChange(clientFirst)}
      </span>
    </section>
  );
}
