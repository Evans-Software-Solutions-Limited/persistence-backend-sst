import { useT } from "@/lib/useT";
import { CAMPAIGNS } from "@/marketing/config";
import { WaitlistForm } from "@/marketing/LeadForms";
import { MarketingLayout } from "@/marketing/MarketingLayout";
import { useSeo } from "@/marketing/seo";
import { useSearchParams } from "react-router";

/**
 * `/updates` (PER-266): the page that posts and bios link to. One job: sign
 * up for Persistence updates by email. It sits in the site's own header,
 * footer and page style, like every other marketing page (Brad, 30 Dec 2026;
 * canvas frame 8d drew it bare).
 *
 * `/updates?c=ig` saves the sign-up against that campaign, when `c` is one of
 * the site's campaign slugs.
 */
export default function Updates() {
  const t = useT();
  const [params] = useSearchParams();
  const asked = params.get("c") ?? "";
  // hasOwn, not `in`: CAMPAIGNS is a plain object with inherited keys.
  const campaign = Object.hasOwn(CAMPAIGNS, asked) ? asked : undefined;
  useSeo({
    title: t("marketing:updates.seoTitle"),
    description: t("marketing:updates.seoDescription"),
    path: "/updates",
  });

  return (
    <MarketingLayout>
      <section className="ph upd-hero">
        <div className="c">
          <h1 className="disp">{t("marketing:updates.title")}</h1>
          <p className="ph-sub">{t("marketing:updates.body")}</p>
          <div className="upd-main">
            <WaitlistForm source="updates" campaign={campaign} />
          </div>
        </div>
      </section>
    </MarketingLayout>
  );
}
