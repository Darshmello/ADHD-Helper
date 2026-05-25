# PRD — The Goblin Killer

> A local-first, browser-based dashboard that helps an unmedicated ADHD brain rewire its dopamine baseline by making hard things visibly rewarding and cheap dopamine boring by contrast.

**Status:** Draft v1
**Owner:** Darsh
**Last updated:** 2026-05-25

---

## 0. Philosophy (the tiebreaker for every decision)

When two designs conflict, choose the one that:
1. Reduces friction to **start** a hard thing, AND
2. Increases friction to **quit** a hard thing, AND
3. Makes the past week's effort **visible** in the first viewport.

If a feature can't be defended under (1), (2), or (3), it doesn't ship.

---

## 1. Constraints

| Constraint | Value |
|---|---|
| Stack | Vanilla JS + JSDoc types, Vite dev server |
| Persistence | IndexedDB (no backend for user data) |
| Backend processes | One optional Node proxy for `.ics` fetch only; stores nothing |
| Theme | Dark mode default `#121212`, high contrast |
| Offline | Fully functional offline except: (a) `.ics` refresh, (b) Coach Review |
| Auth | None |
| Browsers | Modern Chromium + Firefox; no IE/legacy |
| Data retention | Indefinite; aim to support 12+ months of daily use without performance degradation |

---

## 2. Features

Each feature lists: **User story · Acceptance criteria · Success metric · Failure modes · Out of scope.**

---

### F1. Kill Tracker (Dopamine Engine)

**User story.** As someone fighting an urge, I want one tap to log "I won that round" so the act of resisting becomes the reward.

**Acceptance criteria.**
- A grid of Kill Type buttons on the home screen, above the fold.
- Tapping a button logs a Kill with timestamp + Kill Type, persists to IndexedDB, and triggers a confirmation cue (visual flash + short audible tick).
- The home screen shows: today's Kill count, current Streak, and a 3-month GitHub-style Heatmap of daily Kill counts.
- User can add, rename, reorder, and archive Kill Types in Settings.
- Heatmap shading: 0 / 1–2 / 3–5 / 6+ Kills per day.

**Success metric.** Median time from "feeling the urge" to "Kill logged" ≤ 5 seconds (self-reported).

**Failure modes.**
- Misclicks — addressed by requiring the button to be held for 80ms (debounce, not long-press).
- Streak loss feeling punitive — addressed by showing "best streak" alongside "current streak" so a reset isn't total loss.

**Out of scope (v1).** Social sharing. Editing past Kills. Custom heatmap colors.

---

### F2. Custom Pomodoro Engine

**User story.** As someone with time blindness, I want a visual countdown and a customizable work/break cycle so I can build distress-tolerance reps daily.

**Acceptance criteria.**
- User sets work interval and break interval in minutes. Defaults: 25 / 5.
- The timer shows a **shrinking visual** (circle or bar), not just digits. Digits may appear as secondary info.
- An Anchor Quote rotates into view while the timer runs.
- Each completed work interval is a Rep, logged with start time, end time, configured duration.
- Aborting a Rep (closing the app, hitting "stop" before time) logs a Friction Point.
- Weekly + monthly bar chart of Deep Work Minutes shown on a stats screen.

**Success metric.** Number of Reps per day trends upward over weeks 1–4 of use.

**Failure modes.**
- User forgets the timer is running → background tab pause kills accuracy. **Fix:** timer math is based on wall-clock deltas, not `setInterval` ticks.
- Loud audio surprise breaks anti-distraction principle. **Fix:** completion sound is one soft tick; mutable in Settings.

**Out of scope (v1).** Long-break-every-4 cycles. Multiple concurrent timers. Task labels per Rep.

---

### F3. Calendar Integration (iCal + Embed)

**User story.** As someone who plans in Google Calendar, I want today and tomorrow's schedule visible in the dashboard so I don't context-switch to check it. I also want my full Google Calendar UI embedded for visual context.

**Acceptance criteria.**
- Settings holds two user-supplied URLs:
    - **Embed URL** — `https://calendar.google.com/calendar/embed?src=…` used as `iframe src` for visual context.
    - **iCal URL** — private `https://calendar.google.com/calendar/ical/…/basic.ics` used for structured parsing.
- Both URLs are stored only in IndexedDB. Neither appears in any source file, commit, or shell command. UI shows a warning next to the iCal URL field: "Stored unencrypted in your browser. Anyone with this URL can read your full calendar. Don't enter on a shared machine."
- A local Node proxy (`ics-proxy.js`, `127.0.0.1:5174`) fetches the `.ics` text and returns it to the front-end. The proxy stores nothing, logs no URLs or bodies, and refuses any URL not matching the Google Calendar iCal pattern.
- The app parses iCalendar VEVENT entries (start, end, summary, location) for today + tomorrow.
- Calendar screen renders, in order:
    1. Embedded iframe of the user's Google Calendar (uses Embed URL).
    2. Today's events as a time-blocked list with checkboxes (uses iCal URL via proxy).
    3. Tomorrow's events as a second list.
- Manual refresh button on the parsed list; auto-refresh on app open.

**Success metric.** User reports they no longer need to open Google Calendar in a separate tab during work hours.

**Failure modes.**
- Recurring events with RRULE — v1 expands daily recurrences only; weekly/monthly RRULE marked "best-effort" with a known-limitations note.
- Proxy not running — front-end shows clear "start the proxy with `npm run proxy`" message; iframe still renders; app remains usable without parsed events.
- All-day events — shown at top of the day, not as time blocks.
- Invalid / non-Google URL pasted — proxy returns 400 with `{ error: "URL not on allow-list" }`. Front-end shows human-readable error.
- Embed URL missing — iframe area shows a "Configure your calendar in Settings" placeholder.

**Out of scope (v1).** Creating/editing events. Multiple calendars. Non-Google iCal sources (proxy will reject them by design). Encrypting URLs at rest (deferred, same trade-off as the Groq API key).

---

### F4. Day-Before Planning Module

**User story.** As someone whose mornings get hijacked by decision fatigue, I want last night's plan waiting for me so I start without thinking.

**Acceptance criteria.**
- Evening checklist screen (any time after 6pm local) lets the user write tomorrow's 3 primary targets + optional sub-items.
- The plan is locked to a date (the *next* calendar day).
- On the morning of that date, the home screen displays the plan above the fold.
- If the user opens the app the morning after they did **not** create a plan, a warning gate appears: "You skipped last night's plan." Dismissable. Counts as a Friction Point.

**Success metric.** % of days with a Day-Before Plan trends ≥ 70% by week 4.

**Failure modes.**
- User stays up past midnight planning the "next" day → planning is keyed off `tomorrow = local-date + 1`, not session start time.
- Plan never gets reviewed → home screen shows it persistently until any item is checked or the day ends.

**Out of scope (v1).** Plan templates. Plan history search. AI-suggested plans (that's F5).

---

### F5. AI-Powered Weekly Review (Coach Review)

**User story.** As someone who can't see my own patterns, I want an articulate coach to read my week's data and tell me what to fix.

**Acceptance criteria.**
- A "Weekly Review" screen unlocks on Saturday and Sunday (local time).
- Aggregator pulls the past 7 days of: Kills (by type, by day), Reps + aborted Reps + Deep Work Minutes, Friction Points, Calendar events that occurred, **and per-day values of every user-defined Daily Metric (see F6)**.
- **Weekly Check-in form** (rendered *before* the brain-dump and *before* "Generate Review" is enabled). Four 1–5 scales the user rates retrospectively for the past week:
    - **Energy** — drained (1) ↔ electric (5)
    - **Anxiety** — overwhelmed (1) ↔ calm (5) *[note: 5 = best]*
    - **Focus** — scattered (1) ↔ locked-in (5)
    - **Sleep quality** — awful (1) ↔ restorative (5)
  All four scales are required to enable "Generate Review". Each scale has a one-line optional "why" textbox under it. The aggregator emits a `checkIn` block in the Coach Payload with all four scores + optional notes, which becomes `{{check_in}}` in the prompt template.
- A brain-dump textarea (placeholder: "What's on your mind? Anything the numbers miss?") follows the check-in. This becomes `{{brain_dump}}` in the prompt.
- The Coach Prompt Template explicitly instructs the LLM to correlate check-in scores **and Daily Metric timeseries** with the week's data (e.g., "Were the low-Focus days also the low-Rep days? Was anxiety tied to skipped Day-Before Plans? Did Happiness scores track Kill counts?").
- The Coach Payload includes a `dailyMetrics` block (a per-metric array of 7 daily values, with `null` for unrecorded days) substituted into `{{daily_metrics}}` in the prompt.
- User has previously stored a Groq API key in Settings.
- On "Generate Review", the app POSTs to Groq's OpenAI-compatible endpoint with the Coach Prompt Template, placeholders substituted.
- Response renders as three sections: **Past Week Analysis · Present State · Future Week Plan (with 3 prioritized targets)**.
- The generated review is saved with a `created-at`, the full input payload (check-in + brain-dump + aggregated stats), and the output text. Viewable in a history list so the user can re-read past reviews with full context.
- The Coach Prompt Template is hardcoded by default and editable in Advanced Settings, with a "Reset to default" button.

**Success metric.** User completes ≥ 3 Coach Reviews per month and acts on ≥ 1 suggested target per week.

**Failure modes.**
- API key invalid / network error → human-readable error, payload remains in the textarea so nothing is lost.
- LLM hallucination → output is framed as "draft for your review", not gospel; user can regenerate.
- Token budget exceeded → aggregator caps to 7 days; if still too large, falls back to summarized counts only (no per-Kill detail).

**Out of scope (v1).** Streaming responses. Multiple LLM providers. Voice input. Reviewing arbitrary date ranges.

---

### F6. Daily Metrics

**User story.** As someone who can't tell *why* a week went sideways, I want to log one or two short daily signals (e.g. Happiness) so the Coach Review can correlate my mood with my behavior.

**Acceptance criteria.**
- User defines **up to 3 Daily Metrics** in Settings. Hard cap at 3. The app ships with one default: **Happiness** (1–5, "miserable" ↔ "great"). Default can be renamed, relabeled, or deleted.
- Each Daily Metric definition stores: `id`, `name`, `lowLabel`, `highLabel`, `position` (display order), `archived` (bool).
- Home screen shows a **Daily Check-in strip** below the Kill grid: one row per active Daily Metric, with 5 numeric buttons (1–5) and the endpoint labels visible at each end of the row.
- One tap on a number records a Daily Metric Entry for today. Tapping a different number on the same day **overwrites** today's entry (never duplicates).
- **Retro-fill window:** yesterday's row is shown beneath today's, dimmed, also tappable. Days older than yesterday are read-only and not shown in the home strip.
- Today's recorded values are visibly highlighted on the buttons so the user can see at a glance "I already logged this."
- Missed days produce no nag, no warning, and no Friction Point. Missing data is *information*, not failure.
- The Heatmap and other widgets are unaffected by Daily Metrics — they remain Kill-driven only.
- Aggregator's `dailyMetrics` payload for the Coach Review uses metric `name` as the key and a 7-element array `[Mon..Sun]` of values (`number | null`) as the value.

**Success metric.** Median 5+ days/week of at least one Daily Metric logged, after the first 2 weeks of use.

**Failure modes.**
- User adds metric, never logs it, feels guilty seeing an empty row → archived metrics are hidden from the home strip but kept in storage for historical correlation. Settings shows them under "Archived."
- Mood ratings drift (anchoring bias to last week's score) → out of scope to fix automatically; the Coach can call it out in narrative.
- User creates 3 metrics in week 1, abandons 2 → Settings shows a "Last logged: N days ago" hint per metric to make pruning easy.

**Out of scope (v1).** Charts of Daily Metric trends in the app UI (the LLM can describe trends; visual charts can come later). Notifications to log. Logging multiple times per day. Yes/no or emoji metrics (numeric 1–5 only).

---

## 3. Non-functional requirements

| NFR | Target |
|---|---|
| Cold load to interactive | ≤ 1.0 s on modern laptop |
| Kill button → IndexedDB write confirmed | ≤ 100 ms |
| Heatmap render with 365 days of data | ≤ 50 ms |
| Storage growth | Designed for ≥ 100,000 Kill records without UI lag |
| Type-checked | `tsc --noEmit` passes on every commit |
| Tested | Domain logic ≥ 90% unit coverage; one Playwright happy-path per feature |

---

## 4. Out of scope (entire v1)

- Multi-user / accounts / cloud sync
- Mobile app (responsive web only)
- Notifications (push or system)
- Achievements, badges, gamification beyond Streak + Heatmap
- Social features of any kind
- Themes other than dark

---

## 5. Open questions (deferred, not blocking)

- Should the LLM also see the user's editable Kill Type list (to comment on category balance)? Default **no** for v1; revisit after first month of use.
- Should Friction Points have a free-text "why" field? Default **no**; we infer from data first.
- Should the Heatmap weight Kills by type (some Kills are "worth more")? Default **no**; all Kills equal.
