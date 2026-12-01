import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildFoundingInviteEmail } from "../../microservices/core/src/application/founding/foundingInviteEmail";
import { EMAIL_ORIGIN } from "../../microservices/core/src/application/email/emailShell";
import { authEmailDefinitions, buildAuthEmail } from "../email-auth-templates";

/**
 * PER-162: the coach magic-link email must look like our other transactional
 * emails. The HTML Brad pastes into Supabase is the committed
 * `supabase/templates/magic_link.html`; it is compared here with a real app
 * email (the founding invite sent through Resend).
 */

const magic = authEmailDefinitions.find((d) => d.key === "magic_link")!;
const recovery = authEmailDefinitions.find((d) => d.key === "recovery")!;

const invite = buildFoundingInviteEmail({
  tierName: "premium",
  grantKind: "founding",
  months: 6,
  expiresAt: null,
  hasAccount: true,
  email: "buyer@example.com",
  webOrigin: EMAIL_ORIGIN,
  amountMinor: 3000,
  currency: "GBP",
  purchaseSource: "web_checkout",
}).html;

/** The frame around the message: from <body> to the content cell. */
const CONTENT_CELL = 'padding:12px 24px 28px;">';
const header = (html: string) =>
  html.slice(html.indexOf("<body"), html.indexOf(CONTENT_CELL));
/** The company footer, to the end of the document. */
const footer = (html: string) =>
  html.slice(html.indexOf('<td bgcolor="#efeae0"'));

describe("magic-link email (PER-162)", () => {
  it.each([magic, recovery])(
    "$key uses the same header, logo, colours and footer as the app's emails",
    (definition) => {
      const html = buildAuthEmail(definition, 3600).html;
      expect(header(html).length).toBeGreaterThan(100);
      expect(header(html)).toBe(header(invite));
      expect(footer(html)).toBe(footer(invite));
    },
  );

  it("renders the brand: paper, card, gradient bar, logo, wordmark and navy button", () => {
    const html = buildAuthEmail(magic, 3600).html;
    expect(html).toContain('bgcolor="#f5f2eb"'); // paper
    expect(html).toContain("background-color:#fffefb"); // card
    expect(html).toContain("linear-gradient(90deg,#892887,#e94258,#f27224)");
    expect(html).toContain(
      `<img src="${EMAIL_ORIGIN}/apple-touch-icon.png" width="30" height="30" alt="Persistence logo"`,
    );
    expect(html).toMatch(/>Persistence<\/td>/);
    expect(html).toMatch(
      /<td bgcolor="#002c62"[^>]*><a href="\{\{ \.ConfirmationURL \}\}"[^>]*>Sign in<\/a>/,
    );
    expect(html).toContain("Company number 16938357");
    expect(html).toContain(`href="${EMAIL_ORIGIN}/terms"`);
    expect(html).toContain(`href="${EMAIL_ORIGIN}/privacy"`);
  });

  it("keeps Supabase's link working: the button and the copy-paste link both use it", () => {
    const { html, subject } = buildAuthEmail(magic, 3600);
    expect(subject).toBe("Your Persistence sign-in link");
    expect(html.match(/\{\{ \.ConfirmationURL \}\}/g)).toHaveLength(3);
    expect(html).toContain("This link expires in 1 hour.");
    expect(html).not.toMatch(/<script|<form|<link|@import/i);
  });

  it("is the committed file Brad pastes into Supabase", async () => {
    const committed = await readFile(
      fileURLToPath(
        new URL("../../supabase/templates/magic_link.html", import.meta.url),
      ),
      "utf8",
    );
    expect(committed).toContain("{{ .ConfirmationURL }}");
    expect(committed).toContain("apple-touch-icon.png");
    expect(committed).toContain("Your Persistence sign-in link");
    expect(committed).toContain("16938357");
  });
});
