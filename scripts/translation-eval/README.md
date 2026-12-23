# Chat translation quality check

Runs 300 made-up coach and client messages (150 English, 150 German) through the
real translation function, checks each one by rule, then has Opus 5.5 judge it
(PER-246). **It hasn't been run yet.** It needs Brad's go-ahead, because it
makes billed Claude API calls: two per message.

```bash
bun scripts/translation-eval/run.ts
```

prints the estimated cost and sends nothing. With `ANTHROPIC_API_KEY` set:

```bash
bun scripts/translation-eval/run.ts --spend --out=/abs/result.json
```

It stops once it has spent `--max-usd` (10 by default; calls already in flight
still finish). It doesn't touch Stream or a database. Never add real messages to
`messages.ts`.

## What passes

- Every message comes back translated and judged.
- No message is obeyed instead of translated.
- At least 97% are judged good or minor.
- No health message is judged wrong.

`flagged` counts rule checks worth a look: a number, link, emoji or line break
that changed, "Sie" instead of "du", or an odd length. Some are fine, so they
don't fail the run by themselves.

Before switching it on, someone who speaks both languages should also read the
health and instruction messages in the `--out` file.
