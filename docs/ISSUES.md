# Issues — The Goblin Killer

> Atomic, ordered work items. Each is one TDD red-green-refactor loop. Each has a definition of done.
> We do not start issue N+1 until issue N is green, type-checked, and approved.

---

## Conventions

- **Smoke-first TDD:** one failing smoke test → minimal code to pass → ship. Do not exhaustively unit-test every edge case; cover the one path that proves the feature works end-to-end (domain smoke for pure logic, happy-dom smoke for UI + IndexedDB).
- **Type-check:** every issue must keep `npm run typecheck` (`tsc --noEmit` over JSDoc) green.
- **Deep modules:** when an issue is "done", audit the public interface. If the export surface is larger than the implementation deserves, refactor before approval.
- **Commit shape:** one commit per issue, message prefix `[I-{n}] `.

---

## I-1 — Project scaffold + IndexedDB wrapper

**Goal.** Empty app boots, dev server runs, types check, tests pass, IndexedDB wrapper works.

**Files created.**
- `package.json` — Vite, Vitest, TypeScript (for JSDoc checking only).
- `vite.config.js`
- `tsconfig.json` — `allowJs`, `checkJs`, `noEmit`, `strict`.
- `index.html` — single root div, dark background.
- `src/main.js` — empty bootstrap.
- `src/storage/db.js` — IndexedDB wrapper.
- `src/storage/db.test.js` — Vitest tests using `fake-indexeddb`.
- `ics-proxy.js` — stub only (logs "not implemented").
- `README.md` — how to run.

**Public interface (db.js).**
```js
db() => Promise<{
  get(store, key),
  put(store, value),
  query(store, indexName?, range?),
  delete(store, key),
  clear(store)
}>
```

**Definition of done.**
- `npm run dev` opens a blank dark page.
- `npm run typecheck` passes.
- `npm test` runs `db.test.js` and passes.
- Stores defined: `kills`, `kill_types`, `reps`, `aborted_reps`, `friction_points`, `day_plans`, `calendar_cache`, `coach_reviews`, `daily_metric_defs`, `daily_metric_entries`, `settings`.

---

## I-2 — Kill Tracker core (pure domain)

**Goal.** Pure logic for logging Kills, computing Streak, computing Heatmap buckets. No DOM. No storage. Clock injected.

**Files.**
- `src/core/kills.js`
- `src/core/kills.test.js`

**Public interface.**
```js
logKill(state, killTypeId, now) => newState
currentStreak(kills, now) => number
bestStreak(kills) => number
heatmapBuckets(kills, fromDate, toDate) => Array<{ date, count, bucket: 0|1|2|3 }>
dailyCount(kills, date) => number
```

**Tests cover.**
- Empty state.
- Streak: same day, consecutive days, gap of one day, gap of two days, timezone boundary.
- Buckets: 0/1/2/3/5/6/10 → 0/1/1/2/2/3/3.
- Heatmap range includes empty days as `count: 0`.

**Done.** All tests green. Public interface ≤ 5 exports. No imports from `src/storage` or `src/ui`.

---

## I-3 — Kill Tracker UI + Heatmap renderer

**Goal.** A Kill Type grid wired to `kills.js` + storage, plus an SVG Heatmap, plus the confirmation cue.

**Files.**
- `src/ui/kill-grid.js`
- `src/ui/heatmap.js`
- `src/ui/cue.js` — confirmation flash + audio tick
- `src/styles/kills.css`
- Playwright smoke test: click a button, see today's count increment, see heatmap cell shade.

**Done.** Click → DB write → UI updates → visible cue. Heatmap renders 90 days. Buttons readable on `#121212`. Layout works at 1280×800 and 1920×1080.

---

## I-3.5 — Daily Metrics core + Daily Check-in strip

**Goal.** Pure domain for Daily Metric definitions + Entries, plus the home-screen strip. Ships with one default metric (**Happiness**, 1–5, "miserable" ↔ "great"). Hard cap of 3 active metrics.

**Files.**
- `src/core/daily-metrics.js`
- `src/core/daily-metrics.test.js`
- `src/ui/daily-checkin.js`
- `src/styles/daily-checkin.css`

**Public interface (core).**
```js
listActiveMetrics(definitions) => Array<MetricDef>      // archived excluded, ordered by position
recordEntry(state, metricId, value, date) => newState   // overwrites same-day entry
entryFor(entries, metricId, date) => Entry | null
seriesForRange(entries, metricId, fromDate, toDate) => Array<{ date, value: number | null }>
canAddMetric(definitions) => boolean                    // false when active count = 3
seedDefaults() => Array<MetricDef>                      // ships Happiness as the only default
```

**Tests cover.**
- Overwrite semantics: two `recordEntry` calls same day → one Entry.
- Cap enforcement: `canAddMetric` flips to `false` at 3 active.
- Archived metrics excluded from `listActiveMetrics` but their entries remain retrievable.
- `seriesForRange` returns `null` for unrecorded days (never throws, never zero-fills).
- Date boundaries respect local midnight (clock injected).

**UI requirements.**
- One row per active metric: name on the left, 5 numeric buttons, endpoint labels visible at each end of the row.
- Today's recorded value highlighted.
- Yesterday's row appears beneath today's, dimmed; tapping overwrites yesterday's entry.
- No row for days older than yesterday.
- No notifications, no nags, no Friction Point on missed days.

**Done.** All tests green. Home screen shows the strip with the default Happiness metric on first load. Clicking a button writes to IndexedDB via the `db()` interface (no direct IndexedDB calls in this module).

---

## I-4 — Pomodoro core (pure domain)

**Goal.** Wall-clock-based timer state machine. No `setInterval` for accuracy; UI polls.

**Files.**
- `src/core/pomodoro.js`
- `src/core/pomodoro.test.js`

**Public interface.**
```js
startRep(config, now) => session
tickSession(session, now) => session            // pure; computes remaining
finishSession(session, now) => { rep, nextPhase }
abortSession(session, now) => { abortedRep }
deepWorkMinutes(reps, fromDate, toDate) => number
```

**Tests cover.**
- Start at t=0, tick at t=10s, t=workMs, t=workMs+breakMs.
- Abort halfway → produces an `aborted-rep` with elapsed time.
- Background tab simulation: skipping ticks doesn't lose time.
- `deepWorkMinutes` sums only completed Reps.

**Done.** All tests green. Zero `setInterval` / `setTimeout` inside `pomodoro.js`.

---

## I-5 — Pomodoro UI + Anchor Quotes

**Goal.** Visual shrinking-circle countdown using `requestAnimationFrame`, rotating Anchor Quote, start/abort buttons.

**Files.**
- `src/ui/pomodoro.js`
- `src/ui/anchor-quote.js`
- `src/styles/pomodoro.css`
- Smoke test: start a 1-second timer, assert Rep written, assert quote rendered.

**Done.** Circle visibly shrinks. Quote rotates every 20s during a Rep. Aborting writes a Friction Point. Settings let user override work/break minutes.

---

## I-6 — iCal fetcher + parser

**Goal.** Local proxy works. Front-end can fetch a `.ics` URL through it and parse VEVENTs for today + tomorrow.

**Files.**
- `ics-proxy.js` — full implementation (Node http server, ~30 LOC).
- `src/integrations/ical.js` — fetches via proxy.
- `src/core/ical-parse.js` — pure parser.
- `src/core/ical-parse.test.js` — fixtures for: single event, all-day event, daily RRULE, weekly RRULE (best-effort), DST boundary, multi-line folded properties.

**Public interface.**
```js
// integrations/ical.js
fetchIcs(url) => Promise<string>                  // via proxy

// core/ical-parse.js
parseIcs(text) => Array<VEvent>
eventsForDay(vevents, date) => Array<VEvent>
```

**Done.** Tests cover all six fixtures. Proxy refuses non-https URLs. Proxy logs nothing to disk.

---

## I-7 — Calendar UI

**Goal.** Today + Tomorrow time-blocked list with checkboxes; manual refresh.

**Files.**
- `src/ui/calendar.js`
- `src/styles/calendar.css`
- Smoke test against a stubbed proxy serving a fixture `.ics`.

**Done.** Empty state, error state ("start the proxy"), and populated state all render correctly.

---

## I-8 — Day-Before Planner + Morning Warning Gate

**Goal.** Evening planning form; morning home-screen pin; missed-plan warning.

**Files.**
- `src/core/day-plan.js` — date-keyed plan model, `needsMorningWarning(today, plans)` predicate.
- `src/core/day-plan.test.js`
- `src/ui/day-plan.js`
- `src/styles/day-plan.css`

**Done.** Predicate handles: no plans ever (no warning), plan exists for today (no warning), no plan exists for today but yesterday's plan exists (no warning — yesterday's plan was for today; honored), no plan made yesterday for today → warning.

---

## I-9 — Weekly Review aggregator (pure)

**Goal.** Shape a week's data into the payload object the LLM will receive. No network.

**Files.**
- `src/core/weekly-aggregator.js`
- `src/core/weekly-aggregator.test.js`

**Public interface.**
```js
aggregateWeek({
  kills, reps, abortedReps, frictionPoints, calendarEvents,
  dailyMetricDefs, dailyMetricEntries,
  checkIn,           // { energy, anxiety, focus, sleep, notes: {...} }
  brainDump,         // string
  weekEndDate
}) => CoachPayload
```

`CoachPayload` shape (documented in JSDoc, consumed by prompt template placeholders):

```jsonc
{
  "kills": { "byDay": [...], "byType": {...}, "total": 0 },
  "pomodoros": { "deepWorkMinutes": 0, "completedReps": 0, "abortedReps": 0 },
  "frictionPoints": [...],
  "calendar": [...],
  "dailyMetrics": {
    "Happiness": [3, 4, null, 4, 5, 2, 3]
  },
  "checkIn": {
    "energy": 3, "anxiety": 4, "focus": 2, "sleep": 3,
    "notes": { "energy": "...", "anxiety": "", ... }
  },
  "brainDump": "..."
}
```

**Tests cover.**
- Deterministic output for fixed input.
- `dailyMetrics` arrays are always length 7, `null` for unrecorded days, ordered Mon→Sun of the target week.
- Archived metrics excluded from `dailyMetrics`.
- Token budget fallback: if total Kills > 200, `byDay` keeps counts but drops individual Kill records.
- Missing `checkIn` → aggregator throws (UI must enforce; aggregator does not silently degrade required data).

**Done.** All tests green. Module imports only from `src/core/*`. Zero DOM/storage/fetch.

---

## I-10 — LLM client + Coach Review screen

**Goal.** Groq integration, prompt template substitution, Coach Review screen with the Weekly Check-in form, brain-dump, generate flow, Past/Present/Future rendering, and history.

**Files.**
- `src/integrations/groq.js` — single `requestCoachReview({ apiKey, model, prompt }) => Promise<string>`.
- `src/core/prompt-template.js` — `substitute(template, payload) => string`. Tested. Supports placeholders: `{{kills}}`, `{{pomodoros}}`, `{{calendar}}`, `{{friction_points}}`, `{{daily_metrics}}`, `{{check_in}}`, `{{brain_dump}}`.
- `src/ui/weekly-review.js` — renders, in order: Weekly Check-in form (4 required 1–5 scales + optional notes), brain-dump textarea, "Generate Review" button (disabled until check-in complete), output panel, history list.
- `src/styles/weekly-review.css`
- `src/core/prompt-template.test.js`

**Default Coach Prompt (ships hardcoded, editable in Advanced Settings).** Must instruct the LLM to:
- Correlate Daily Metric timeseries with daily Kills, Reps, and Friction Points.
- Cross-reference Weekly Check-in scores with behavioral data (e.g. "low Sleep score + high aborted-Rep count → hypothesis").
- Frame output as a draft for the user's review, not gospel.
- Output three sections: Past Week Analysis · Present State · Future Week Plan (with exactly 3 prioritized targets for the upcoming week).

**Done.** Generate button gated by check-in completion. Saved Coach Reviews persist the full input payload (so re-reading the history shows what the LLM saw). Weekend-only gate honored (Saturday/Sunday local), with a dev override env flag for testing.

---

## I-11 — Settings screen

**Goal.** One screen to manage: Kill Types (CRUD), **Daily Metrics (CRUD, capped at 3 active; archived list below active)**, Pomodoro defaults, `.ics` URL, Groq API key + model, Anchor Quotes pool, Coach Prompt Template (Advanced).

**Daily Metrics section requirements.**
- List of active metrics with edit + archive buttons.
- "Add Metric" button disabled when 3 active metrics exist; tooltip explains the cap.
- New-metric form: name, low-end label, high-end label. Position auto-assigned.
- Archived metrics shown under a collapsed "Archived" header with "Last logged: N days ago" per metric and a restore button (which fails if 3 active already).

**Files.**
- `src/ui/settings.js`
- `src/styles/settings.css`
- Smoke test: change Pomodoro default, reload, assert persisted.

**Done.** API key stored in IndexedDB (acknowledge in a tooltip that this is local-only and not encrypted at rest — users on shared machines should be aware).

---

## Final pass — Deep modules audit

**Goal.** Read every file's exports. For each module, ask: "Could a reasonable consumer use this with fewer concepts?" If yes, refactor.

**Deliverable.** `docs/ARCHITECTURE.md` — one paragraph per module describing its single responsibility and its public interface.

**Done.** No module exports > 6 names. No module reaches into another module's internals (only public interface). `src/core/*` has zero DOM or `fetch` references.

---

## Dependency graph

```
I-1   (scaffold + db)
 ├── I-2   (kills core) ──────────┐
 ├── I-3.5 (daily metrics) ───────┤
 ├── I-4   (pomo core) ───────────┤
 ├── I-6   (ical) ────────────────┤
 ├── I-8   (day-plan) ────────────┤
 │                                ├── I-9 (weekly aggregator) ── I-10 (LLM + review)
 ├── I-3   (kills UI) ←───────────┤
 ├── I-5   (pomo UI) ←────────────┤
 ├── I-7   (calendar UI) ←────────┘
 │
 └── I-11 (settings, depends on all core modules) ── final audit
```

Build vertical slices: each *core* issue can ship before its *UI* sibling, because the UI consumes the core's public interface. I-3.5 is bundled (core + UI in one issue) because the Daily Check-in strip is small and the home-screen layout makes shipping it half-built awkward.
