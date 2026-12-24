import { Link } from "react-router";
import { useT } from "@/lib/useT";
import { IconLock } from "../ui/icons";

/** The 11 client tabs (C3, K layout). Web shows all of them. */
const TABS = [
  "Overview",
  "Training",
  "Nutrition",
  "Check-ins",
  "Photos",
  "Body",
  "Habits",
  "Messages",
  "Resources",
  "Notes",
  "Settings",
] as const;
export type ClientTab = (typeof TABS)[number];

/** What each tab is called on screen; the `ClientTab` itself is its id. */
const TAB_KEYS = {
  Overview: "webCoach:clientPage.tabOverview",
  Training: "webCoach:say.training",
  Nutrition: "webCoach:say.nutrition",
  "Check-ins": "webCoach:say.checkIns",
  Photos: "webCoach:clientPage.tabPhotos",
  Body: "webCoach:say.body",
  Habits: "webCoach:say.habits",
  Messages: "webCoach:clientPage.tabMessages",
  Resources: "webCoach:say.resources",
  Notes: "webCoach:say.notes",
  Settings: "webCoach:clientPage.tabSettings",
} as const satisfies Record<ClientTab, string>;

/**
 * `open` tabs link to `hrefFor(tab)`. Locked tabs (an invited client) show a
 * lock and say why; tabs not on the web yet are shown but inert.
 */
export function ClientTabs({
  selected,
  open,
  locked,
  lockedReason,
  hrefFor,
  counts = {},
  hidden = [],
}: {
  selected: ClientTab;
  open: readonly ClientTab[];
  locked: boolean;
  lockedReason: string;
  hrefFor: (tab: ClientTab) => string;
  /** PER-203: a tab's count (K2a "Check-ins 1"); 0 or absent shows none. */
  counts?: Partial<Record<ClientTab, number>>;
  /** PER-209: tabs left out of the strip (C11d has no Settings). */
  hidden?: readonly ClientTab[];
}) {
  const t = useT();
  return (
    <div className="tabs" role="tablist" aria-label={t("webCoach:say.client")}>
      {TABS.filter((tab) => !hidden.includes(tab)).map((tab) => {
        const label = t(TAB_KEYS[tab]);
        if (open.includes(tab)) {
          return (
            <Link
              key={tab}
              role="tab"
              aria-selected={tab === selected}
              aria-label={
                counts[tab]
                  ? t("webCoach:clientPage.tabNew", {
                      tab: label,
                      count: counts[tab],
                    })
                  : undefined
              }
              to={hrefFor(tab)}
            >
              {label}
              {!!counts[tab] && (
                <span className="mono tab-count" aria-hidden="true">
                  {counts[tab]}
                </span>
              )}
            </Link>
          );
        }
        return (
          <span
            key={tab}
            role="tab"
            aria-selected={false}
            aria-disabled="true"
            aria-label={
              locked
                ? `${label}, ${lockedReason}`
                : t("webCoach:clientPage.tabNotOnWeb", { tab: label })
            }
            title={locked ? undefined : t("webCoach:clientPage.notOnWebTitle")}
          >
            {locked && <IconLock size={14} />}
            {label}
          </span>
        );
      })}
    </div>
  );
}
