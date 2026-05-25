# Glossary — The Goblin Killer

> Shared vocabulary for the project. If a concept isn't defined here, we don't use the term in code, commits, or UI copy.
> When we disagree about a name, we update this file *before* we change code.

---

## Core domain

### Goblin
The impulse toward cheap dopamine — porn, doomscrolling, junk media, video games, fridge-grazing, anything that gives a hit without paying a cost.
Not a person, not a feeling, not a moral failing. A pattern.

### Kill
A single logged act of distress tolerance. One button press = one Kill.
A Kill is **the moment of choosing the hard path**, not the completion of a hard task.
Walking away from an urge is a Kill. Starting work despite friction is a Kill. Sitting with discomfort for 60 seconds is a Kill.

### Kill Type
A named category of Kill, displayed as a button in the grid. Examples: `walked-away-from-urge`, `ate-in-silence`, `did-pull-ups`, `started-work-despite-friction`.
User-editable. Each Kill Type has an emoji/glyph, a label, and a created-at date.

### Rep
A completed Pomodoro work interval. Phrase: "Sitting still is the rep."
Half-finished Pomodoros do not count as Reps. They count as `aborted-rep` events for friction analysis.

### Deep Work Minute
One minute of an *uninterrupted* Pomodoro work interval. Sum of these is the headline Pomodoro stat.

### Friction Point
A passively logged moment when the user almost quit — Pomodoro aborted, Day-Before Plan skipped, app closed mid-Rep. These feed the LLM's "where did you struggle this week" analysis.

### Anchor Quote
A short line displayed at points of high friction. Rotates from a fixed pool:
- "Do you hate losing more than you hate the feeling of being uncomfortable?"
- "Kill the Goblin."
- "Sitting still is the rep."
- (More can be added in Settings.)

### Day-Before Plan
Tomorrow's checklist, written tonight. Locked in by the user before sleep.
If the checklist exists and is unopened the next morning, the morning UI shows a warning gate ("You skipped last night's plan — open it before continuing").

### Coach Review
The LLM-generated weekly review. Past / Present / Future framework. Runs on weekends only. Pulls the week's Kills, Reps, Friction Points, Calendar events, Weekly Check-in answers, and Daily Metric timeseries into a single payload.

### Weekly Check-in
A retrospective form filled out on the Weekly Review screen *before* "Generate Review" becomes enabled. Four required 1–5 scales: **Energy**, **Anxiety** (5 = best/calm), **Focus**, **Sleep quality**. Each has an optional one-line "why" textbox. Becomes `{{check_in}}` in the prompt template.

### Daily Metric
A user-defined daily signal — name + 1–5 scale + endpoint labels (e.g. "Happiness: miserable ↔ great"). Up to 3 active Daily Metrics per user. The app ships with **Happiness** as the default.

### Daily Metric Entry
One recorded value (1–5) of one Daily Metric for one date. Logged with one tap from the home screen's Daily Check-in strip. Re-tapping a different number on the same day overwrites the entry; days are never duplicated. Missed days are silent — no nag, no Friction Point.

### Daily Check-in Strip
The home-screen row(s) for logging Daily Metric Entries. Shows today + (dimmed) yesterday for retro-fill. Older days are not shown here; they live in storage and feed the Coach Review only.

### Streak
Consecutive days with at least one Kill. Resets at local midnight on a zero-Kill day.

### Heatmap
The 3-month grid showing per-day Kill *counts*, shaded GitHub-style:
- 0 Kills → empty
- 1–2 Kills → low
- 3–5 Kills → medium
- 6+ Kills → high

---

## System / architecture

### Storage
IndexedDB, accessed only via the `db()` interface in `src/storage/`. Nothing else in the codebase touches IndexedDB directly.

### Core Module
Pure domain logic in `src/core/`. No DOM, no `fetch`, no `Date.now()` passed as default — clocks are injected. 100% unit-testable.

### Integration
External-world adapter in `src/integrations/`. One file per external boundary (`groq.js`, `ical.js`). Each exposes a single function. Swappable.

### UI Module
Rendering and event wiring in `src/ui/`. Receives state, emits intent events. Does not own state.

### iCal Proxy
A ~20-line Node script (`ics-proxy.js`) that runs on `localhost:5174`. It fetches a `.ics` URL provided by the front-end and returns the raw text. It stores nothing. It exists only because browsers block CORS on Google's `.ics` endpoints.

### Coach Prompt Template
The string sent to Groq, with placeholders `{{kills}}`, `{{pomodoros}}`, `{{calendar}}`, `{{friction_points}}`, `{{brain_dump}}` substituted before send. Default ships with the app; user can edit in Advanced Settings; user can reset to default.

---

## UX rules (terms used in commits and PRs)

### Frictionless Entry
The app opens to a usable state in ≤ 1 second from cold load. No login, no splash, no modal.

### Visual Momentum
Any screen the user lands on shows *proof of past wins* within the first viewport. Heatmap, streak counter, total Kills, weekly Deep Work bar.

### Anti-Distraction
Dark background (`#121212`), high contrast text, no decorative animation, no notification badges, no red dots, no sound except the Kill confirmation cue.

### Approval Gate
A checkpoint between build phases where the human reviews and says "go" before the next phase starts. Used during development, not at runtime.
