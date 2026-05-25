# Architecture — The Goblin Killer

> Final deep-modules audit, written after all PRD features (F1–F6) shipped.
>
> Every module gets one paragraph: its single responsibility and its public
> interface. If a module's interface grew past 6 names, the audit forced a
> refactor before publishing this doc.

---

## Boundary rules (enforced)

1. **`src/core/*`** has zero DOM, zero `fetch`, zero IndexedDB. Pure data and
   pure functions only. Time is injected as a `Date` argument; the clock is
   never read inside a core module.
2. **`src/integrations/*`** owns network access (proxy fetch, Groq POST) and
   nothing else. No DOM, no IndexedDB.
3. **`src/storage/*`** owns IndexedDB. Nothing else touches `indexedDB` directly.
4. **`src/ui/*`** is the only layer allowed to import from any other layer.
5. **Every module ≤ 6 public exports.** Verified below.

---

## `src/storage/db.js` — IndexedDB wrapper (`db`, `ALL_STORES`)

Owns the 11 object stores defined by the PRD (`kills`, `kill_types`, `reps`,
`aborted_reps`, `friction_points`, `day_plans`, `calendar_cache`,
`coach_reviews`, `daily_metric_defs`, `daily_metric_entries`, `settings`) and
exposes a stable handle: `db()` resolves to `{ get, put, query, delete, clear }`.
Connections are cached per database name so test isolation works by passing a
unique name. No business logic; if a domain rule belongs in core, it belongs
there, not here.

---

## `src/core/dates.js` — date helpers (`localDateString`, `addLocalDays`)

The single source of truth for "what local day is this?" Every other module
that needs a `'YYYY-MM-DD'` key or a calendar-day delta imports from here.
Functions anchor at local noon so DST jumps never round a date the wrong way.

---

## `src/core/kills.js` — Kill Tracker domain (`logKill`, `removeKill`, `dailyCount`, `currentStreak`, `bestStreak`, `heatmapBuckets`)

Pure logic for the dopamine engine. `currentStreak` honors a one-day grace
period so today's empty Kill count doesn't break a real streak. `heatmapBuckets`
produces a dense 90-day series (zero-filled empty days) and applies the PRD
bucket scale `0 / 1–2 / 3–5 / 6+`. State shape: `{ kills: Kill[] }`. No DOM,
no storage.

---

## `src/core/kill-types.js` — Kill Type catalog (`seedKillTypes`, `activeKillTypes`, `makeKillType`)

The four seed Kill Types ship in `seedKillTypes`. `activeKillTypes` excludes
archived entries and sorts by `position`. `makeKillType` is the one place that
slugifies user input into a stable `id`.

---

## `src/core/pomodoro.js` — Pomodoro engine (`DEFAULT_CONFIG`, `startRep`, `tickSession`, `finishSession`, `abortSession`, `deepWorkMinutes`)

A wall-clock state machine with **no** `setInterval` or `setTimeout`. The UI
polls `tickSession` on `requestAnimationFrame`; accuracy comes from `Date`
deltas, which survive background-tab throttling. `finishSession` returns the
completed `Rep` plus the next-phase Session; `abortSession` returns a Friction
Point's worth of data. `deepWorkMinutes` is the daily/weekly aggregator over
completed Reps.

---

## `src/core/daily-metrics.js` — Daily Metrics (`seedDefaults`, `listActiveMetrics`, `canAddMetric`, `recordEntry`, `entryFor`, `seriesForRange`)

Owns the user-defined daily signals (default ships with **Happiness** 1–5).
`recordEntry` is upsert by `(metricId, date)` — re-tapping a number overwrites,
never duplicates. `canAddMetric` enforces the hard cap of 3 active metrics.
`seriesForRange` returns one slot per day in the requested window, with `null`
for unrecorded days so the LLM can distinguish "skipped" from "rated zero".

---

## `src/core/day-plan.js` — Day-Before planner (`seedEmptyPlan`, `planForDate`, `isPlanningTime`, `nextPlanDate`, `needsMorningWarning`, `toggleTarget`)

A `DayPlan` is keyed by the local date it **serves** (the day it applies to).
`isPlanningTime` opens the evening form at 18:00 local. `needsMorningWarning`
implements the four ISSUES bullets: no warning on first run, no warning if a
plan exists for today or yesterday, otherwise warn. `toggleTarget` flips a
single target's `done` flag without mutating its plan.

---

## `src/core/ical-parse.js` — iCal parser (`parseIcs`, `eventsForDay`)

Pure RFC 5545 parser. Implements line unfolding, escaped-text decoding, DAILY
RRULE expansion, all-day vs timed events, and a VTIMEZONE skip. Out of scope
for v1: TZID conversion (we keep UTC instants; UI formats them), EXDATE,
RECURRENCE-ID overrides. `eventsForDay` filters and sorts events for a given
calendar day window.

---

## `src/core/weekly-aggregator.js` — Coach payload builder (`aggregateWeek`, `DEFAULT_COACH_PROMPT`)

Shapes seven days of behavioral data into the JSON payload the LLM sees:
Kills (total, byType, byDay), Pomodoros (deep work minutes, completed,
aborted), Friction Points, Calendar items (with completion flags), Daily
Metric series (one array per active metric), the Weekly Check-in, and the
brain dump. `DEFAULT_COACH_PROMPT` is the ADHD week-by-week coach default (Safren/Barkley/
Hallowell/Rosier/CHADD-informed); editable in Settings. Placeholders include
`{{week_range}}`, `{{coach_history}}` (prior saved reviews for continuity), and
the weekly data blocks.

---

## `src/core/prompt-template.js` — placeholder substitution (`substitute`)

`{{key}}` substitution. Strings pass through; objects are JSON.stringified.
Used by Coach Review to splice the aggregated payload into the user-editable
prompt template.

---

## `src/integrations/ical.js` — iCal fetch (`fetchIcs`)

Talks to the local Node proxy at `127.0.0.1:5174`. Returns raw `.ics` text or
throws a user-facing error. Never logs URLs or bodies.

---

## `src/integrations/groq.js` — LLM client (`requestCoachReview`)

POSTs to Groq's OpenAI-compatible chat endpoint. Single function:
`{ apiKey, model, prompt } => Promise<string>`. Rejects empty responses;
surfaces Groq's error message when the API rejects the request.

---

## `src/ui/kill-grid.js` — Kill Tracker UI (`renderKillTracker`)

Renders the Kill Type grid, today's Kill count, current streak, best streak,
today's logged-kills list (with delete buttons for accident correction), and
the yearly heatmap with a year selector. Enforces the 80ms minimum hold via
`cue.js`.

---

## `src/ui/heatmap.js` — heatmap renderer (`renderHeatmap`, `availableYears`, `yearKillTotal`)

GitHub-style SVG contribution graph for a calendar year. `renderHeatmap` takes
`Kill[]` and `{ year, now }`; cells outside the year or in the future are
blank. `availableYears` returns the year list (newest first) the user has
data for, walking back to the year of the earliest kill. `yearKillTotal`
counts kills within a single year for the header line.

---

## `src/ui/cue.js` — Kill confirmation cue (`heldLongEnough`, `playKillCue`, `MIN_HOLD_MS_REF`)

80ms hold check + visual flash + one soft audio tick on successful Kill log.
`MIN_HOLD_MS_REF` is exported only for tests to time the synthetic events.

---

## `src/ui/anchor-quote.js` — Anchor Quote rotation (`ANCHOR_QUOTES`, `ROTATE_EVERY_MS`, `quoteAt`, `renderAnchorQuote`)

Picks the current quote for a running Rep based on session-start delta and
the 20s rotation cadence. Defaults shipped here; Settings can override via the
`anchor.quotesPool` setting key.

---

## `src/ui/pomodoro.js` — Pomodoro UI (`renderPomodoro`, `pomodoroTestHooks`, `circleProgress`, `formatRemainingMs`)

Shrinking-circle SVG ring, rAF polling, full-screen Focus overlay with
minimize button. Test hooks exposed for `vitest`'s rAF simulation; not used in
production.

---

## `src/ui/daily-checkin.js` — Daily Check-in strip (`renderDailyCheckin`)

One row per active Daily Metric, with today's 1–5 buttons and a dimmed
yesterday row for retro-fill. Tapping a number upserts. No nags on skipped
days — missing data is information, not failure.

---

## `src/ui/calendar.js` — Calendar (`renderCalendarSection`, `calendarEventsForWeek`)

Renders the iframe embed plus parsed today/tomorrow event lists with
completion checkboxes. Checked events persist to `calendar_cache` and feed
the weekly aggregator. `calendarEventsForWeek` is the read-side helper the
Weekly Review uses to merge live `.ics` events with stored completions.

---

## `src/ui/day-plan.js` — Day-Before planner UI (`renderDayPlan`)

Renders the morning warning gate (and logs a Friction Point on first appear
per day), today's plan with target checkboxes, and the evening form for
tomorrow's targets + sub-items.

---

## `src/ui/weekly-review.js` — Coach Review screen (`renderWeeklyReview`, `isCoachReviewAvailable`)

Weekend-gated (Friday–Sunday local; `VITE_DEV_WEEKEND_OVERRIDE=1` for
dev). Renders the required 4-scale Weekly Check-in, brain-dump textarea,
disabled-until-complete Generate button, and a 5-entry history list.
`isCoachReviewAvailable` is exported so other modules can decide whether to
link here without re-implementing the gate.

---

## `src/ui/settings.js` — Settings page (`renderSettings`)

Single screen for: Kill Types CRUD, Daily Metrics CRUD (cap at 3 active +
archived list with "last logged" hint), Pomodoro defaults, Calendar URLs
(with URL allow-list validation), Groq API key + model, Anchor Quotes pool,
and Coach Prompt Template (Advanced, collapsed). Hash route: `#/settings`.

---

## `src/ui/home.js` — Home route (`renderHome`)

Composes, in PRD order: Day Plan → Kill Tracker → Calendar → Weekly Review →
Daily Check-in → Pomodoro. The app header + nav lives in `main.js`; `home.js`
fills `#route-root`.

---

## `src/main.js` — bootstrap + hash router

Two routes: `#/` (home) and `#/settings`. The app header is rendered once and
the routed `<main>` swaps content on `hashchange`. Hash routing was preferred
over a real router to keep the bundle deps at zero outside Vite/Vitest.

---

## `ics-proxy.js` — local iCal proxy (run separately)

A ~30-LOC Node http server on `127.0.0.1:5174`. Refuses any URL that doesn't
match the Google Calendar iCal allow-list. Stores nothing, logs status codes
only — never URLs or bodies.

---

## Out-of-scope drift watch

If a future change tries to:

- Read the clock inside `src/core/*` → put a `now` parameter in the signature.
- `fetch` from `src/core/*` or `src/ui/*` → route through `src/integrations/*`.
- Touch `indexedDB` outside `src/storage/db.js` → use the `db()` handle.
- Export a 7th name from any module → split the module, or inline the helper.

Each of those is a bigger change than it looks. The reason this app is
maintainable is that those boundaries hold.
