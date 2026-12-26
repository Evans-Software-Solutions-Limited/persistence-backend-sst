# Persistence

The Persistence training app, coach website and backend, by Evans Software
Solutions Limited.

This is a company repository, not a template. See [LICENSE](./LICENSE) for who
owns it, and [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) for the parts
that come from elsewhere.

## What's here

| Path                 | What it is                                      |
| -------------------- | ----------------------------------------------- |
| `packages/mobile`    | iPhone and Android app (Expo)                   |
| `packages/web`       | Marketing site, coach website and admin site    |
| `microservices/core` | API and background jobs (Elysia on AWS Lambda)  |
| `packages/db`        | Database tables and access (Drizzle)            |
| `packages/i18n`      | Every text in the app and websites, by language |
| `packages/seed`      | Exercise, food and demo data                    |
| `supabase`           | Database migrations and sign-in email templates |
| `infra`              | AWS resources (SST)                             |
| `specs`              | Feature specs and milestone briefs              |

## Working on it

Start with [AGENTS.md](./AGENTS.md) and [CLAUDE.md](./CLAUDE.md).

```bash
bun install
bun run prettier:check
bun run typecheck
bun run lint
bun run build
bun run test:unit
```

Use `bun run test:unit`, not `bun test`, which runs the wrong test runner.
