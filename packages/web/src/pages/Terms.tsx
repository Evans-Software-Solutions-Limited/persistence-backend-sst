import { COACH_CANCEL_PATH } from "@/lib/coachPlans";
import { MarketingLayout } from "@/marketing/MarketingLayout";
import { useSeo } from "@/marketing/seo";

/**
 * Public terms of service. Rendered at /terms with no auth gate so the URL can
 * be listed in App Store Connect metadata and linked from the app's settings.
 * Wrapped in the marketing shell so it matches the rest of the site.
 */
export function Terms() {
  useSeo({
    title: "Terms of Service — Persistence",
    description:
      "The terms governing your use of Persistence, including subscriptions, health disclaimer and liability.",
    path: "/terms",
  });

  return (
    <MarketingLayout>
      <section className="legal">
        <span className="kicker c-accent legal-kicker">Legal</span>
        <h1>Terms of Service</h1>
        <p className="legal-updated">Last updated: 30 December 2026</p>

        <h2>Acceptance of terms</h2>
        <p>
          By creating an account or using Persistence (the "app"), you agree to
          these Terms of Service. If you do not agree, please do not use the
          app.
        </p>

        <h2>Permitted use</h2>
        <p>
          Persistence is provided for your personal fitness tracking. You agree
          to use the app only for lawful purposes and not to misuse it,
          interfere with its operation, or attempt to access data belonging to
          other users.
        </p>

        <h2>Subscriptions</h2>
        <p>
          Some features require payment. Standard in-app subscriptions are
          billed through your app store account and renew automatically unless
          cancelled; you can manage or cancel them through your app store
          account settings. Coach plans bought on our website are sold by Evans
          Software Solutions Limited, paid by card through Stripe, and renew
          automatically every month or year at the price shown when you bought
          until cancelled. You can turn off renewal at any time: sign in to your
          coach workspace, open You and choose Cancel plan, or go to{" "}
          <a href={COACH_CANCEL_PATH}>the Cancel plan page</a>. You keep access
          until the end of the period you have paid for.
        </p>
        <p>
          We may also allocate administrative fixed-term access, including
          founding or complimentary grants. A grant is not a purchase, does not
          renew automatically, and expires at the recorded end of its access
          period. Any crowdfunding contribution is separate and does not buy or
          determine access.
        </p>

        <h2>Cancelling and refunds for UK consumers</h2>
        <p>
          This section applies if you are a consumer in the UK and your
          subscription started on or after 1 January 2027. You are a consumer if
          you bought it wholly or mainly for use outside your business.
        </p>
        <p>
          You can cancel and ask for a refund, without giving a reason, within
          14 days of:
        </p>
        <ul>
          <li>buying the subscription;</li>
          <li>
            a free trial or introductory offer ending and the full price
            starting; or
          </li>
          <li>a renewal for 12 months or more.</li>
        </ul>
        <p>
          If you cancel within 14 days of buying on our website, we refund
          everything you paid. If you cancel after a trial, an offer or a
          renewal, we may keep a part of the payment for the days between that
          date and the day you cancel. Your access ends when you cancel this
          way. We pay refunds within 14 days, to the payment method you used.
        </p>
        <p>
          If you bought on our website, email us at the address below and say
          you want to cancel. If you bought in the app, ask the store that
          charged you: Apple, through Purchase History in your Apple Account
          settings, or Google Play. If the store can't help, email us.
        </p>
        <p>
          Nothing in these terms takes away your rights under consumer law,
          including if the app is faulty or not as described.
        </p>

        <h2>Health disclaimer</h2>
        <p>
          Persistence is a tracking tool and does not provide medical advice.
          The information in the app is for general fitness purposes only and is
          not a substitute for professional medical guidance. Consult a
          qualified professional before beginning any exercise or nutrition
          programme.
        </p>

        <h2>No warranty</h2>
        <p>
          The app is provided "as is" and "as available", without warranties of
          any kind, whether express or implied. We do not warrant that the app
          will be uninterrupted, error-free, or free of harmful components.
        </p>

        <h2>Limitation of liability</h2>
        <p>
          To the fullest extent permitted by law, we will not be liable for any
          indirect, incidental, or consequential damages arising from your use
          of the app.
        </p>

        <h2>Governing law</h2>
        <p>
          These terms are governed by the laws of England and Wales, without
          regard to conflict-of-law principles.
        </p>

        <h2>Contact</h2>
        <p>
          Questions about these terms can be sent to{" "}
          <a href="mailto:admin@evans-software-solutions.com">
            admin@evans-software-solutions.com
          </a>
          .
        </p>
      </section>
    </MarketingLayout>
  );
}

export default Terms;
