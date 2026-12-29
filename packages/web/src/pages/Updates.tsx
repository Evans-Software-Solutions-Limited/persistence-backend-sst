import { useT } from "@/lib/useT";
import { CAMPAIGNS } from "@/marketing/config";
import "@/marketing/fonts";
import "@/marketing/marketing.css";
import { WaitlistForm } from "@/marketing/LeadForms";
import { useSeo } from "@/marketing/seo";
import { Link, useSearchParams } from "react-router";

/**
 * `/updates` (PER-266, canvas frame 8d): the page that posts and bios link
 * to. One job: sign up for Persistence updates by email. No site navigation,
 * so nothing competes with the form on a phone.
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
    <div className="mkt">
      <div className="upd-page">
        <Link to="/" className="upd-brand">
          {t("common:brand")}
        </Link>
        <main className="upd-main">
          <h1 className="upd-title">{t("marketing:updates.title")}</h1>
          <p className="upd-sub">{t("marketing:updates.body")}</p>
          <WaitlistForm source="updates" campaign={campaign} />
        </main>
        <div className="upd-foot">
          <Link to="/#download">{t("marketing:store.getApp")}</Link>
        </div>
      </div>
    </div>
  );
}
