/** Command-line arguments of `seed:demo`. */

export interface DemoArgs {
  email: string | undefined;
  stage: string | undefined;
  reset: boolean;
}

export class ArgsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ArgsError";
  }
}

export const USAGE =
  "Usage: bun run seed:demo --stage staging --email <owner email>  |  bun run seed:demo --stage staging --reset";

/**
 * Parses `--email <v>` / `--email=<v>`, `--stage <v>` / `--stage=<v>` and
 * `--reset`. Unknown flags are an error, so a typo can't silently change what
 * runs.
 */
export function parseDemoArgs(argv: readonly string[]): DemoArgs {
  const out: DemoArgs = { email: undefined, stage: undefined, reset: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--reset") {
      out.reset = true;
      continue;
    }
    const match = /^--(email|stage)(?:=(.*))?$/.exec(arg);
    if (!match) throw new ArgsError(`Unknown argument "${arg}". ${USAGE}`);
    const key = match[1] as "email" | "stage";
    let value = match[2];
    if (value === undefined) {
      value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) {
        throw new ArgsError(`--${key} needs a value. ${USAGE}`);
      }
      i++;
    }
    value = value.trim();
    if (value === "") throw new ArgsError(`--${key} needs a value. ${USAGE}`);
    out[key] = value;
  }
  // Reset removes every demo row whoever owns it, so it needs no email.
  if (!out.email && !out.reset) {
    throw new ArgsError(`--email is required. ${USAGE}`);
  }
  return out;
}
