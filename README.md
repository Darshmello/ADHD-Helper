# The Goblin Killer

A local-first, browser-based dashboard for unmedicated ADHD brains. Designed to rewire dopamine baseline by making "doing hard things" visually rewarding — Kill counters, GitHub-style activity heatmaps, visual Pomodoro reps, daily mood metrics, and an LLM-powered Weekly Coach Review.

Read the docs in this order:

1. [`docs/PRD.md`](docs/PRD.md) — what we're building and why
2. [`docs/GLOSSARY.md`](docs/GLOSSARY.md) — domain vocabulary (Kill, Rep, Goblin, etc.)
3. [`docs/ISSUES.md`](docs/ISSUES.md) — ordered, TDD-shaped build plan
4. [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — module-by-module final audit

## Run

```bash
npm install
npm run dev          # opens http://localhost:5173
```

## Test

```bash
npm test             # vitest run
npm run typecheck    # tsc --noEmit against JSDoc-typed JS
```

## iCal proxy (optional)

The Calendar feature needs a tiny local proxy because Google blocks browser CORS on private `.ics` URLs. The proxy stores nothing; it forwards bytes and exits when you stop it.

```bash
npm run proxy        # http://localhost:5174
```

If you don't use the Calendar feature, you never need to start the proxy.

## App layout

- `#/` — home (Day plan, Kill Tracker, Calendar, Weekly Coach Review, Daily Check-in, Pomodoro)
- `#/settings` — Kill Types, Daily Metrics, Pomodoro defaults, Calendar URLs, Groq API key + model, Anchor Quotes, Coach prompt

## Stack

- Vanilla JS + JSDoc types (no transpile; type-checked via `tsc --noEmit`)
- Vite dev server + Vitest test runner
- IndexedDB for all user data (no backend, no accounts, no telemetry)
- Groq's OpenAI-compatible REST endpoint for the Weekly Coach Review (opt-in, BYO key)
