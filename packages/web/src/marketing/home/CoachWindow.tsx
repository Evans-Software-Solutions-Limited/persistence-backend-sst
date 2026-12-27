import { useT } from "@/lib/useT";
import { useExtraScreens, useNear } from "../phone/extras";

/** The coach website in a browser window, with the coach's phone beside it. */
export function CoachWindow() {
  const t = useT();
  const [ref, near] = useNear<HTMLDivElement>();
  const Website = useExtraScreens(near)?.CoachWebsite;
  return (
    <div
      ref={ref}
      className="hm-window"
      role="img"
      aria-label={t("marketing:screen.alt.website")}
    >
      <div className="hm-window-bar">
        <i />
        <i />
        <i />
      </div>
      <div className="hm-window-page" aria-hidden="true">
        {Website && <Website />}
      </div>
    </div>
  );
}
