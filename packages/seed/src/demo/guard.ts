/**
 * Production guard for the staging demo seed.
 *
 * The demo seed writes fake clients, a coach subscription and weeks of
 * history into the account it is pointed at. It must never reach production,
 * so it refuses unless BOTH hold:
 *
 *  1. The caller passed `--stage staging` explicitly (no default stage).
 *  2. `DATABASE_URL` does not name the production Supabase project. The
 *     project ref appears in the pooler user (`postgres.<ref>`) and in a
 *     direct host (`db.<ref>.supabase.co`), so any URL containing the ref, in
 *     any case, anywhere, is refused, as is a URL whose decoded form contains
 *     it.
 *
 * The workflow adds a third, independent check: its demo steps refuse to run
 * when the selected GitHub Environment is `Production`.
 */

/** The production Supabase project ref. Never seed demo data here. */
export const PRODUCTION_PROJECT_REF = "opcvjypsoivaxerahbal";

/** The only stage the demo seed accepts. */
export const ALLOWED_STAGE = "staging";

/** Demo users' email domain; the owner may never be one of them. */
export const DEMO_EMAIL_DOMAIN = "persistence.test";

export class UnsafeTargetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeTargetError";
  }
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Throws {@link UnsafeTargetError} unless the target is staging and not
 * production. Returns nothing on success.
 */
export function assertSafeTarget(input: {
  stage: string | undefined;
  databaseUrl: string | undefined;
  email?: string;
}): void {
  if (input.stage !== ALLOWED_STAGE) {
    throw new UnsafeTargetError(
      `Refusing to run: pass --stage ${ALLOWED_STAGE} explicitly (got ${
        input.stage === undefined ? "no --stage" : `--stage ${input.stage}`
      }). The demo seed only ever runs against staging.`,
    );
  }
  const url = input.databaseUrl?.trim() ?? "";
  if (url === "") {
    throw new UnsafeTargetError(
      "Refusing to run: DATABASE_URL is not set. Use the staging environment's connection string.",
    );
  }
  const haystack = `${url}\n${safeDecode(url)}`.toLowerCase();
  if (haystack.includes(PRODUCTION_PROJECT_REF)) {
    throw new UnsafeTargetError(
      "Refusing to run: DATABASE_URL points at the PRODUCTION Supabase project. The demo seed only ever runs against staging.",
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new UnsafeTargetError(
      "Refusing to run: DATABASE_URL is not a valid postgres URL.",
    );
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new UnsafeTargetError(
      `Refusing to run: DATABASE_URL must be a postgres URL (got ${parsed.protocol}).`,
    );
  }
  if (input.email !== undefined) {
    const email = input.email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      throw new UnsafeTargetError(
        `Refusing to run: --email must be an email address (got "${input.email}").`,
      );
    }
    if (email.endsWith(`@${DEMO_EMAIL_DOMAIN}`)) {
      throw new UnsafeTargetError(
        `Refusing to run: --email must be a real account, not a demo user (@${DEMO_EMAIL_DOMAIN}).`,
      );
    }
  }
}
