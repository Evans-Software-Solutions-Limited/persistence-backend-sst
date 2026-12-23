import { useT } from "@/lib/useT";
import { Link } from "react-router";
import { MarketingLayout } from "@/marketing/MarketingLayout";
import { useSeo } from "@/marketing/seo";

const ACCOUNT_EMAIL = "admin@evans-software-solutions.com";

export function DeleteAccount() {
  const t = useT();
  useSeo({
    title: t("marketing:deleteAccount.seo.title"),
    description: t("marketing:deleteAccount.seo.description"),
    path: "/delete-account",
  });

  return (
    <MarketingLayout>
      <section className="legal">
        <span className="kicker c-accent legal-kicker">
          {t("marketing:deleteAccount.kicker")}
        </span>
        <h1>{t("marketing:deleteAccount.title")}</h1>

        <p>{t("marketing:deleteAccount.intro")}</p>

        <h2>{t("marketing:deleteAccount.canTitle")}</h2>
        <p>{t("marketing:deleteAccount.can")}</p>

        <h2>{t("marketing:deleteAccount.cannotTitle")}</h2>
        <p>
          {t("marketing:deleteAccount.emailBefore")}{" "}
          <a href={`mailto:${ACCOUNT_EMAIL}`}>{ACCOUNT_EMAIL}</a>{" "}
          {t("marketing:deleteAccount.emailAfter")}
        </p>

        <h2>{t("marketing:deleteAccount.whatTitle")}</h2>
        <p>
          {t("marketing:deleteAccount.whatBefore")}{" "}
          <Link to="/privacy">{t("marketing:deleteAccount.whatLink")}</Link>{" "}
          {t("marketing:deleteAccount.whatAfter")}
        </p>

        <p>
          {t("marketing:deleteAccount.elseBefore")}{" "}
          <Link to="/support">{t("marketing:deleteAccount.elseLink")}</Link>.
        </p>
      </section>
    </MarketingLayout>
  );
}

export default DeleteAccount;
