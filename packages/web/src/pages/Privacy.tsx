import { MarketingLayout } from "@/marketing/MarketingLayout";
import { useSeo } from "@/marketing/seo";

/**
 * Public privacy policy. Rendered at /privacy with no auth gate so the URL can
 * be listed in App Store Connect metadata and linked from the app's settings.
 * Wrapped in the marketing shell so it matches the rest of the site.
 *
 * ⚠ This page and `packages/mobile/.../PrivacyPolicyPresenter.tsx` are two
 * copies of the SAME document. They diverged once already (the in-app copy sat
 * at "January 2025" while this one said nothing about age at all — two
 * contradicting live policies is itself a UK GDPR Art 5(1)(a) accuracy
 * problem). Change both together, or neither — both have tests pinning the
 * legally-weighted claims, so a one-sided edit fails CI.
 *
 * ONE deliberate divergence: the "Cookies and the Persistence website" section
 * below has no in-app counterpart, because an in-app screen sets no website
 * cookies. That is the only content difference; anything else is a bug.
 *
 * Every factual claim below was checked against the code on 2026-08-03 (cookies
 * section re-checked 2026-08-13 for the Meta Pixel consent gate). Do NOT add a
 * claim here that the implementation does not actually deliver. Three claims in
 * particular are load-bearing on code that must keep existing:
 *
 *   - The firm 12-month retention window depends on `dataRetentionSweep` running
 *     nightly off `accountPurgeCron`. Remove that sweep and this becomes false.
 *   - "Every summary about you is deleted" when a coaching relationship ends
 *     depends on the `clientAiSummaries` delete in
 *     `endCoachClientRelationship`. Teardown is a SOFT end that revives the same
 *     row on reconnect, so without that delete the summaries come back.
 *   - "nothing is stored until you choose Accept" depends on the consent gate in
 *     `lib/metaPixel.ts` (`initMetaPixel` no-ops unless
 *     `hasConsent("advertising")`, spec-30 R3.5). Remove that gate and the pixel loads pre-consent
 *     and this becomes false. Turnstile is deliberately NOT mentioned: it is
 *     dormant unless its site key is set, so a claim about it would be false.
 *
 * Still deliberately loose: "at least" six years for the provider
 * webhook-event tables, which are never pruned, so retention there is unbounded.
 */
export function Privacy() {
  useSeo({
    title: "Privacy Policy — Persistence",
    description:
      "How Persistence collects, uses and protects your data. We never sell your personal data, and your training, nutrition and health data is never used for advertising.",
    path: "/privacy",
  });

  return (
    <MarketingLayout>
      <section className="legal">
        <span className="kicker c-accent legal-kicker">Legal</span>
        <h1>Privacy Policy</h1>
        <p className="legal-updated">Last updated: 29 December 2026</p>

        <p>
          Persistence ("we", "us", "our") is a fitness-tracking application
          operated by Evans Software Solutions Limited, a company registered in
          England and Wales (company number 16938357), whose registered office
          is 320 Loughborough Road, West Bridgford, Nottingham, NG2 7FB. Evans
          Software Solutions Limited is the data controller responsible for your
          personal data.
        </p>
        <p>
          We are registered with the UK Information Commissioner's Office (ICO).
          Our ICO registration number is <strong>ZC204325</strong>.
        </p>
        <p>
          This policy explains what data we collect, how we use it, the legal
          bases we rely on, who we share it with, and the rights you have over
          your information.
        </p>

        <h2>Who can use Persistence</h2>
        <p>
          Persistence is intended for users aged 13 or over. We do not knowingly
          collect personal data from anyone under that age.
        </p>
        <p>
          If you are under 18, please talk to a parent or guardian before
          sharing your health or body information with a coach — a coach you
          connect with will be able to see your body measurements.
        </p>
        <p>
          If you are a parent or guardian and believe your child under 13 has
          created an account, please contact us at{" "}
          <a href="mailto:admin@evans-software-solutions.com">
            admin@evans-software-solutions.com
          </a>{" "}
          and we will delete the account and its data promptly. If we become
          aware that an account belongs to someone under 13, we will delete it
          and the associated data without undue delay.
        </p>

        <h2>Information we collect</h2>
        <ul>
          <li>
            <strong>Account details</strong> — your email address and, if you
            choose Sign in with Apple, the identifier Apple provides.
          </li>
          <li>
            <strong>Workout data</strong> — the workouts, sessions, sets, reps,
            exercises, and personal records you log.
          </li>
          <li>
            <strong>Nutrition data</strong> — meals, food entries, calories, and
            macronutrients you record.
          </li>
          <li>
            <strong>Photos &amp; images</strong> — when you choose to use
            AI-assisted food logging, the meal photo you capture or upload is
            analysed to estimate its nutritional content. Photos you set as a
            profile picture are also stored. See "AI features and what they do
            with your data" below for what happens to the photos you submit.
          </li>
          <li>
            <strong>Health &amp; body metrics</strong> — measurements such as
            body weight and body fat, and, where you grant permission, data read
            from Apple Health or Health Connect. This is special-category
            (health) data under UK data protection law, which we process only
            with your explicit consent.
          </li>
          <li>
            <strong>Food preferences</strong> — the allergens you tell us to
            avoid, any dietary pattern you choose (such as vegetarian, vegan,
            gluten-free, halal or kosher), foods you dislike or like, and how
            much effort you want a meal to take. Allergen information is health
            data, and a dietary pattern may reveal a religious or philosophical
            belief — choosing halal or kosher, or vegetarian or vegan. Both are
            special-category data, which we process only with your explicit
            consent. You can change or clear these at any time.
          </li>
          <li>
            <strong>Goals &amp; progress</strong> — the goals, habits, and
            progress information you create.
          </li>
          <li>
            <strong>Technical data</strong> — limited diagnostic information
            about your device and errors or crashes in the app, used to keep the
            service secure and reliable.
          </li>
        </ul>
        <p>
          Your profile picture is served from a public web address so that it
          can be displayed to coaches and other users you connect with. It is
          not listed, indexed, or published anywhere else, but it is not
          protected by a password — if you would rather it were not reachable
          that way, you can remove your profile picture at any time in the app.
        </p>

        <h2>How we use your information</h2>
        <p>
          We use your data to provide the core features of the app: storing and
          displaying your workouts, nutrition, and progress; syncing your data
          across your devices; and, where applicable, sharing it with a coach or
          trainer you have explicitly connected with. We do not sell your
          personal data, and we never use your workouts, nutrition, progress or
          health data for advertising &mdash; none of it is sent to Meta or any
          advertising network.
        </p>
        <p>
          If you ask for Persistence updates by email, on this website or where
          the app offers the choice, we use your email address to send you
          product updates, tips and offers. We keep a record of what you agreed
          to, when and where, so that we can show it and honour it. You can stop
          these emails at any time with the unsubscribe link in any of them, or
          by contacting us. We then keep your address on record only so that we
          do not email you again. Deleting your account stops them too.
        </p>

        <h2>AI features and what they do with your data</h2>
        <p>
          Several features in the app use an AI model to interpret something you
          have given us. In every case the processing is carried out by our AI
          provider, Anthropic (Claude), and{" "}
          <strong>nothing you send is used to train AI models</strong>, ours or
          anyone else&apos;s. Translation between you and your coach uses the
          same provider: see that section below.
        </p>
        <ul>
          <li>
            <strong>Food logging from a photo</strong> — the meal photo you
            capture is analysed to estimate its nutritional content.
          </li>
          <li>
            <strong>Food logging from a description</strong> — if you type what
            you ate, or ask us to match an ingredient, that text is analysed to
            estimate its nutritional content.
          </li>
          <li>
            <strong>Recipes from a photo</strong> — the image you provide is
            analysed to extract the ingredients and method.
          </li>
          <li>
            <strong>Equipment scanning and workout adaptation</strong> — a photo
            of your gym is analysed to identify the equipment available, and
            your workout and the equipment list are used to suggest substitute
            exercises.
          </li>
          <li>
            <strong>Meal suggestions</strong> — when you ask us to suggest a
            meal that fits your remaining targets for the day, we send those
            targets, a shortlist of foods, the foods you have said you like,
            your chosen effort level, and any note you add about what you fancy.
            Your allergens and dietary or religious patterns are{" "}
            <strong>applied on our servers</strong> to build that shortlist —
            they are not themselves sent to the AI provider. Every suggestion is
            then re-checked against your allergens and patterns on our servers
            before you see it.
          </li>
          <li>
            <strong>Meal plans</strong> — when you ask us to build a day's meal
            plan, or to swap a single meal within one, we send your daily
            targets, a shortlist of foods, the foods you have said you like,
            your chosen effort level, and any note you add. As with meal
            suggestions, your allergens and dietary or religious patterns are{" "}
            <strong>applied on our servers</strong> to build that shortlist —
            they are not themselves sent to the AI provider — and every meal is
            re-checked against them on our servers before you see the plan.
          </li>
          <li>
            <strong>Coach summaries</strong> — if you have consented to share
            your data with a coach, your coach can generate a written summary of
            your recent progress. To produce it we send your first name, your
            weight and goal weight, your personal records, and your recent
            training, nutrition and habit adherence to our AI provider. Unlike
            the features above, the summary that comes back{" "}
            <strong>is stored</strong>, so your coach can read it again without
            regenerating it. When the coaching relationship ends — whether you
            leave your coach or they remove you — every summary about you is
            deleted at that moment, so nothing reappears if you later reconnect.
            Summaries are also deleted with your account.
          </li>
        </ul>
        <p>
          <strong>We do not store the images and text you submit.</strong> On
          our servers they are held only in memory for as long as the analysis
          takes, and are then discarded — there is no photo library of your
          meals, recipes or gym on our servers. What is kept is only the result
          you choose to save (for example the nutritional values in your food
          log), the coach summary described above, and the link to any recipe
          you imported, which we keep on the saved recipe so you can find the
          original.
        </p>
        <p>
          Everything these features produce is a suggestion, not a measurement.
          You can review and change any value before saving it, and no decision
          is taken about you on the basis of an AI output alone.
        </p>
        {/* This subsection must stay LAST in the AI section. Nothing closes an
            <h3> but the next heading, so anything placed after it is
            semantically scoped inside it — and the paragraph above is the
            document's automated-decision statement, which must not end up filed
            under a heading whose first sentence is "This one does not involve
            AI." */}
        <h3>Importing a recipe from a link</h3>
        <p>
          This one does not involve AI. When you give us a recipe's web address,
          our servers fetch that page on your behalf and read the recipe data
          the site publishes in a machine-readable format. Because the request
          comes from our servers rather than your device, the site you named
          sees a request from us, not from you. No AI model is involved, and we
          do not keep a copy of the page — only the ingredients and method you
          choose to save, and the link itself.
        </p>
        <p>
          Anthropic deletes what we send, and what it sends back, within 30
          days. It may keep it for longer where the law requires, or for up to
          two years where its safety systems flag it as breaking its usage
          policy.
        </p>

        <h2>Legal bases for using your data</h2>
        <p>
          Under UK data protection law we must have a legal basis for processing
          your personal data. We rely on the following:
        </p>
        <ul>
          <li>
            <strong>Performance of a contract (Article 6(1)(b))</strong> — we
            process your account, workout, nutrition, goal and progress data in
            order to provide the app you have signed up for, and to manage your
            subscription.
          </li>
          <li>
            <strong>Explicit consent (Article 9(2)(a))</strong> — some of what
            you give us is special-category data: your health and body metrics,
            the allergens you ask us to avoid, and — in your dietary patterns —
            information that may reveal a religious or philosophical belief. We
            process all of it, and share it with a coach where you choose to,
            only on the basis of your explicit consent, which you can withdraw
            at any time.
          </li>
          <li>
            <strong>Legitimate interests (Article 6(1)(f))</strong> — we process
            limited technical data to keep the app secure and reliable, to
            diagnose errors and crashes, to prevent fraud and abuse of our
            service, and to defend legal claims. We have considered your rights
            and interests in each case and have concluded that this processing
            is necessary and does not override them. You can object to this
            processing at any time by contacting us.
          </li>
          <li>
            <strong>Legal obligation (Article 6(1)(c))</strong> — we retain
            certain records, such as transaction records, where the law requires
            us to.
          </li>
        </ul>

        {/* PER-239: the privacy-notice wording signed off by Brad on 8 Dec
            2026 (specs/28-coach-data-sharing-consent/drafts/), the version
            for the release with Sleep and heart data. */}
        <h2>Sharing data with your coach</h2>
        <p>
          If you connect with a coach or trainer in the app, you choose what
          they can see before anything is shared, and you give your explicit
          consent. You choose separately for each coach, one area at a time:
        </p>
        <ul>
          <li>
            <strong>Workouts and records:</strong> your workout sessions and
            personal records.
          </li>
          <li>
            <strong>Food and calories:</strong> your food log, calories and
            macros, and the plan meals you log.
          </li>
          <li>
            <strong>Weight and body:</strong> your body measurements, including
            weight and body fat.
          </li>
          <li>
            <strong>Habits and steps:</strong> your goals, your habits and your
            daily steps.
          </li>
          <li>
            <strong>Progress photos:</strong> the progress photos you take in
            the app.
          </li>
          <li>
            <strong>Sleep and heart data:</strong> your sleep (how long you
            slept each night and its stages, where known) and your resting heart
            rate, for up to the last four weeks.
          </li>
        </ul>
        <p>
          Every area starts switched off. Sleep, heart rate, body and other
          health information is special-category (health) data under UK data
          protection law. We share it with a coach only with your explicit
          consent, and only with the coaches you choose.
        </p>
        <p>
          You can change what a coach sees at any time from Train › Plan, and
          the change applies straight away. You can withdraw all consent by
          ending coaching with that coach, which immediately stops all further
          sharing. If you later start coaching with them again, you choose
          again.
        </p>
        <p>
          We keep a record of what you agreed to share, and when you changed or
          withdrew it. We also keep a record of when a coach viewed your data,
          for 12 months, so we can answer any request about who has seen your
          information.
        </p>

        <h2>Translation between you and your coach</h2>
        <p>
          If you and your coach use different languages, we translate what you
          write to each other. The translating is done by an AI model from
          Anthropic (Claude), and nobody else. A translation is always marked as
          one, and the original is one tap away.
        </p>
        <ul>
          <li>
            <strong>Chat messages</strong> — the messages you and your coach
            send each other, in both directions.
          </li>
          <li>
            <strong>What your coach writes for you</strong> — workout and
            programme names, descriptions and exercise notes; form titles,
            descriptions, questions, help text and choices; meal plan names,
            notes and meal names, and the note sent with a plan; resource
            titles; briefs and welcome messages.
          </li>
          <li>
            <strong>What you write for your coach</strong> — typed form and
            check-in answers, the details you add after a &quot;Yes&quot;, and
            the note on a finished workout. This includes typed answers to
            consent or declaration questions.
          </li>
        </ul>
        <p>
          Messages, notes and answers can include health details, such as an
          injury or a medical condition. Whatever you type is sent, including
          any names and health details in it. We send the text, the language
          wanted and fixed instructions; we do not add your name, email address
          or account details. Text over 3,000 characters, or with no words in
          it, is not sent. Neither is an answer that is only a date, a number
          (such as &quot;80 kg&quot;), or your own or your coach&apos;s name.
          Private coach notes, client profile notes, session planning notes and
          coaches&apos; replies to form answers are not translated.
        </p>
        <p>
          Because these can include health details, we translate chat messages,
          the briefs and notes your coach writes to you, your workout notes and
          your typed answers only if you, the client, give your explicit
          consent. The app asks you separately for each coach, and separately
          from sharing your data with them. Without it, none of that text is
          sent and you both see it as it was written. Your coaching does not
          depend on it. When you agree, up to 100 of the most recent messages
          between you are translated too.
        </p>
        <p>
          You can withdraw at any time in Settings, under Language. We then stop
          sending new text straight away and delete the saved translations.
          Those in chat are hidden at once and removed from Stream shortly
          afterwards. Your consent also ends when coaching ends, and we ask
          again for a new coach or if the wording changes. We keep a record of
          what you chose and when, until your account or your coach&apos;s is
          erased.
        </p>
        <p>
          Workouts, programmes, forms, meal plans and resources that a coach
          writes to use with their clients are translated without this consent.
        </p>
        <p>
          Chat messages are translated when they are sent or edited. Other text
          is translated when the app or website of the person reading it loads
          it, while the coach is actively coaching that client.
        </p>
        <p>
          Anthropic may process what we send in the United States, Europe, Asia
          or Australia, and stores data in the United States. It does not use it
          to train AI models. It deletes what we send within 30 days, with the
          exceptions described above.
        </p>
        <p>Who can see a translation, and how long we keep it:</p>
        <ul>
          <li>
            <strong>Chat</strong> — stored by Stream, beside the original
            message, and seen by the people who can read that chat. When the
            client withdraws consent, or coaching ends, the translations are
            removed for both people; the coach can still read the original
            messages. Otherwise a translation is kept with its message and
            deleted when the account of the person who wrote the message is
            erased. If a message is edited and not translated again, the earlier
            translation is hidden but kept with the message.
          </li>
          <li>
            <strong>What your coach writes</strong> — stored in our database and
            shown only to clients of that coach who can already read the
            original (a brief, or the note with a plan, only to the client it
            was written to). It is deleted when the original is changed or
            deleted, including when the coach&apos;s account is erased; a
            brief&apos;s translation goes with the client&apos;s notification.
            After coaching ends it is no longer shown, but is kept for as long
            as the original.
          </li>
          <li>
            <strong>What you write for your coach</strong> — stored in our
            database and seen only by the coach it was written to. It is deleted
            as soon as the answer or note is changed or deleted, the workout is
            deleted, coaching ends, you stop sharing Workouts (workout notes
            only), or you or the coach ask for your account to be deleted.
          </li>
          <li>
            <strong>Saved on phones</strong> — the app saves some translations
            for offline use and removes them when you sign out. A phone that is
            offline keeps its copy until it next connects.
          </li>
        </ul>
        <p>
          Deleting your account: from the moment you ask, no text between you
          and your coach or clients is sent for translation. Text already on its
          way to Anthropic cannot be called back, but the result is thrown away.
          A chat that is already open can keep showing translations for up to
          about 24 hours, or until it is reloaded, and the other person can
          still see chat translations made earlier. Translations of what a coach
          writes are kept but not shown, for as long as the original is. If you
          cancel the deletion, translation starts again.
        </p>
        <p>
          Reporting a translation: in the app you can report a bad translation.
          We store who reported it, which translation, the language (for chat)
          and the time, not the text. To look into a report, someone on our team
          reads the message or translation. A chat report is deleted when your
          account or the other person&apos;s is erased, or with the record of
          that coaching. Any other report is deleted with the translation or
          your account.
        </p>
        <p>
          We also keep a record that a translation was made (the account it
          counts against, the time, how long it took and what it cost), never
          the text. It is deleted when that account is erased.
        </p>

        <h2>Third-party services</h2>
        <p>
          We rely on a small number of trusted providers to operate the app.
          Each processes only the data needed for its function:
        </p>
        <ul>
          <li>
            <strong>Supabase</strong> — authentication and database hosting.
          </li>
          <li>
            <strong>Apple</strong> — all subscription purchases made in the iOS
            app are processed by Apple through In-App Purchase. We never see or
            hold your card details.
          </li>
          <li>
            <strong>RevenueCat</strong> — subscription and purchase management.
          </li>
          <li>
            <strong>Stripe</strong> — card payment processing for any
            subscription paid directly rather than through the App Store, such
            as an arrangement made with us through our website. Stripe handles
            the card details; we never see or store them.
          </li>
          <li>
            <strong>Expo</strong> — delivery of push notifications.
          </li>
          <li>
            <strong>Stream (GetStream.io)</strong> — storage and delivery of the
            messages you exchange with your coach or clients, including their
            translations. If you have a coaching chat and use the app in German,
            your Stream profile also records that you read German, so that chat
            notifications reach you in German and the other person&apos;s app
            knows which language you use. Stream may process this in the United
            States.
          </li>
          <li>
            <strong>Amazon Web Services (AWS)</strong> — hosting.
          </li>
          <li>
            <strong>Anthropic</strong> — the AI processing behind the features
            described above, including translation between you and your coach.
          </li>
          <li>
            <strong>Sentry</strong> — error and crash reporting to help us keep
            the app reliable. Technical error data is automatically scrubbed to
            remove personal information before it is sent.
          </li>
          <li>
            <strong>Resend</strong> — email delivery and list management for
            coach enquiries and for product updates, tips and offers, where you
            have asked to hear from us. You can unsubscribe at any time.
          </li>
        </ul>

        <h2>Where your data is stored and international transfers</h2>
        <p>
          Your personal data is stored in the United Kingdom and the European
          Economic Area, except as described here. The AI processing described
          above is carried out by Anthropic, which may process data in the
          United States, Europe, Asia or Australia, and stores data in the
          United States. Messages, and their translations, are stored by Stream,
          which may process them in the United States.
        </p>
        <p>
          Some of our providers are based outside the UK, and their support or
          engineering teams may need to access data from another country in
          order to operate or troubleshoot the service. Where that happens, the
          transfer is protected by one of the safeguards recognised under UK
          data protection law:
        </p>
        <ul>
          <li>
            the UK International Data Transfer Agreement, or the UK Addendum to
            the European Commission's standard contractual clauses; or
          </li>
          <li>
            a finding of adequacy by the UK government in respect of the
            destination country.
          </li>
        </ul>
        <p>
          You can ask us for more detail about the safeguards applying to a
          particular provider by contacting us at{" "}
          <a href="mailto:admin@evans-software-solutions.com">
            admin@evans-software-solutions.com
          </a>
          .
        </p>

        <h2>How we protect your data</h2>
        <p>
          We take the security of your data seriously, particularly your health
          and body information.
        </p>
        <ul>
          <li>
            Data is encrypted in transit between your device and our servers
            using industry-standard TLS.
          </li>
          <li>Data stored on our servers is encrypted at rest.</li>
          <li>
            Access to our production systems is limited to those who need it to
            operate the service, protected by multi-factor authentication on our
            hosting console, and logged.
          </li>
          <li>
            Your data is scoped to your account. Every request is authorised
            against your own identity before any data is returned. Coaches can
            only see the data of clients who have given explicit consent, and
            only the categories described above.
          </li>
          <li>
            Coach access to client health and fitness data is recorded in an
            access log, so we can tell you who has viewed your information.
          </li>
          <li>
            Technical error reports sent to our error-monitoring provider are
            automatically scrubbed to remove personal information.
          </li>
        </ul>
        <p>
          No system can be guaranteed completely secure. If we ever become aware
          of a breach affecting your personal data, we will assess it promptly
          and, where the law requires, notify the Information Commissioner's
          Office and you.
        </p>

        <h2>Data retention</h2>
        <p>
          We keep your data for as long as your account is active. When you
          request deletion, your account is deactivated immediately and
          scheduled for permanent deletion 30 days later. During that 30-day
          window you can restore your account by signing back in and confirming
          when prompted — your data is not removed until the window ends.
        </p>
        <p>
          If you don't sign back in, your account and associated personal data —
          workouts, nutrition logs, progress and personal records, custom
          workouts and recipes, your goals and habits, your health and body
          measurements, your food preferences, your subscription record, and
          your profile including your profile photo — are permanently deleted
          once the 30 days have passed. The record of your consent to coach
          sharing, and the log of when a coach accessed your data, are deleted
          along with your account.
        </p>
        <p>
          A limited amount of information is kept for longer, or on a separate
          clock, where we are required to keep it or need it to protect our
          position:
        </p>
        <ul>
          <li>
            <strong>Administrative access grants and contributions</strong> — if
            we allocate fixed-term access, we keep your email address, tier,
            grant type and duration while needed to provide and audit that
            access. If you separately make a crowdfunding contribution, we may
            also record its amount, method, reference and date for six years to
            meet accounting and legal obligations. Contribution information is
            kept even if you later delete your account; the account link itself
            is removed. A contribution is not required for a grant.
          </li>
          <li>
            <strong>Transaction and subscription records</strong> — we keep the
            event records our payment and subscription providers send us when
            you subscribe, renew or cancel. Depending on the event, these can
            include your account identifier, the plan purchased, your billing
            email address, and the type and last four digits of a card used for
            a historic subscription. We keep them for at least six years from
            the end of the relevant financial year, because our tax and
            accounting obligations require it.
          </li>
          <li>
            <strong>Coach access records</strong> — the log of when a coach
            accessed your data is kept for up to 12 months, so that we can
            answer any question you raise about who has seen your information.
            Records older than 12 months are deleted automatically each night,
            and the log is deleted in full with your account.
          </li>
          <li>
            <strong>
              Apple Health and Health Connect activity and sleep data
            </strong>{" "}
            — where you have granted permission for us to read it, this is kept
            for up to 12 months. Older records are deleted automatically each
            night, and all of it is deleted with your account.
          </li>
          <li>
            <strong>Records relating to a legal claim or dispute</strong> —
            retained until the matter is resolved and any applicable limitation
            period has expired.
          </li>
        </ul>
        <p>
          These records are kept to the minimum necessary and are not used to
          rebuild your account or profile.
        </p>

        <h2>Your rights</h2>
        <p>
          Under UK data protection law you have the right to access, correct, or
          delete your personal data; to restrict or object to how we process it;
          to receive a copy of it in a portable format; and, where we rely on
          your consent, to withdraw that consent at any time.
        </p>
        <p>
          You can access and update your information from within the app. You
          may request deletion of your account at any time from the app's
          profile settings, which starts the 30-day process described above —
          signing back in during that window and confirming restores your
          account, and no further action is taken. You can withdraw consent to
          coach sharing at any time by removing your coach. You may also contact
          us to exercise any of these rights.
        </p>
        <p>
          We will respond to any request about your rights within one month of
          receiving it. If your request is complex or you have made several, we
          may need up to a further two months, and we will tell you if that is
          the case.
        </p>
        <p>
          We do not make any decision about you based solely on automated
          processing that has a legal effect or otherwise significantly affects
          you. The outputs of the AI features described above — nutritional
          estimates, extracted recipes, suggested exercise substitutions, meal
          suggestions and coach summaries — are suggestions you and your coach
          can review and change, and are not decisions of that kind.
        </p>
        <p>
          If you have a concern about how we handle your data, you have the
          right to lodge a complaint with the Information Commissioner's Office
          (ICO), the UK supervisory authority, at{" "}
          <a href="https://ico.org.uk/make-a-complaint/">
            ico.org.uk/make-a-complaint
          </a>{" "}
          or by calling their helpline on 0303 123 1113. We would, however,
          appreciate the chance to address your concerns first, so please do
          contact us before approaching the ICO.
        </p>

        <h2>Email updates and website enquiries</h2>
        <p>
          If you sign up for Persistence updates or send a coach enquiry through
          this website, we collect the details you give us — your email address,
          and for a coach enquiry your name and any information you add about
          your practice (such as how many clients you train or the tools you use
          today). We use these details only to email you the product updates,
          tips and offers you asked for, and to respond to your enquiry. With a
          sign-up for updates we also record which page you signed up on and the
          wording you agreed to.
        </p>
        <p>
          Our lawful basis is your consent, which you give by ticking the box on
          the form. The box is never ticked for you. You can withdraw your
          consent at any time by using the unsubscribe link in any email or by
          contacting us at the address below — withdrawing it does not affect
          anything we did beforehand. After you unsubscribe we keep your address
          on record only so that we do not email you again, and we never sell
          these details. Where you have consented, a hashed version of your
          email may be shared with Meta to measure our advertising &mdash; see
          &ldquo;Advertising and measurement&rdquo; below &mdash; and you can
          withdraw that consent at any time.
        </p>

        <h2>Cookies and the Persistence website</h2>
        <p>
          Cookies on this website are grouped into categories.
          Strictly-necessary items &mdash; like your light or dark theme choice
          &mdash; are always on, stored locally in your browser, and never sent
          anywhere. Everything else is optional and off until you opt in.
        </p>
        <p>
          There are two optional categories. <strong>Advertising</strong>: with
          your consent we set a Meta (Facebook) cookie &mdash; <code>_fbp</code>
          , plus <code>_fbc</code> if you arrive from one of our adverts &mdash;
          so we can measure whether our advertising brings people to
          Persistence. Meta Platforms Ireland Limited is the third party
          involved, and this data is shared with Meta.{" "}
          <strong>Affiliate measurement</strong>: if you arrive from a partner
          such as Blue Light Card and consent, Tradedoubler sets a cookie (
          <code>TRADEDOUBLER</code>) on our site so that the partner can be
          credited for a sign-up that came from them. Tradedoubler AB is the
          third party involved; it receives an anonymous click identifier and
          the fact and value of a purchase, never your name or your training,
          food or health data.
        </p>
        <p>
          We ask first. On the cookie banner you can <strong>Accept all</strong>
          , <strong>Reject all</strong>, or <strong>Manage</strong> your choice
          for each category; nothing optional is stored until you opt in, and
          rejecting sets nothing. You can change your choice at any time using
          the &ldquo;Cookie settings&rdquo; link in the footer of any page;
          withdrawing consent removes these cookies. If we ever add a new
          optional cookie category we will ask you again rather than rely on an
          earlier choice. Nothing about your training, food or health is ever
          shared with Meta.
        </p>

        <h2>Advertising and measurement</h2>
        <p>
          We measure whether our advertising brings people to Persistence. Where
          you have given consent, our servers send Meta Platforms Ireland
          Limited a limited set of website events &mdash; such as joining the
          waitlist or tapping &ldquo;Get the app&rdquo; &mdash; including a
          hashed (irreversible) version of your email address where you provided
          one. This is used only to measure our own advertising, is never sold,
          and never includes your training, nutrition or health data. If you
          separately opt in inside the Persistence app, its Meta SDK sends only
          an app-install/opening measurement and the device&apos;s advertising
          identifier; it does not send workouts, health, nutrition, purchases,
          names, account IDs or anything you type. Mobile consent can be
          withdrawn in the app&apos;s Privacy Settings.
        </p>
        <p>
          Our lawful basis for this measurement is your consent (UK GDPR Article
          6(1)(a)). You can withdraw it at any time using the &ldquo;Cookie
          settings&rdquo; link in the footer of any page.
        </p>

        <h2>Changes to this policy</h2>
        <p>
          If we change this policy we will update the "Last updated" date above,
          and where the change is significant we will tell you in the app.
          Previous versions are retained in our records and are available on
          request.
        </p>

        <h2>Contact</h2>
        <p>
          If you have any questions about this policy or your data, contact us
          at{" "}
          <a href="mailto:admin@evans-software-solutions.com">
            admin@evans-software-solutions.com
          </a>
          .
        </p>
      </section>
    </MarketingLayout>
  );
}

export default Privacy;
