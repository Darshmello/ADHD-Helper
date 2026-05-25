// @ts-check
/**
 * @file Weekly Review aggregator — shapes data for the Coach LLM.
 */
import { deepWorkMinutes } from './pomodoro.js';
import { listActiveMetrics, seriesForRange } from './daily-metrics.js';
import { localDateString, addLocalDays } from './dates.js';

/**
 * @typedef {import('./kills.js').Kill} Kill
 * @typedef {import('./pomodoro.js').Rep} Rep
 * @typedef {import('./daily-metrics.js').MetricDef} MetricDef
 * @typedef {import('./daily-metrics.js').MetricEntry} MetricEntry
 * @typedef {import('./ical-parse.js').VEvent} VEvent
 */

/**
 * @typedef {Object} CalendarSummaryItem
 * @property {string} date
 * @property {string} summary
 * @property {string} time
 * @property {boolean} completed
 */

/**
 * @typedef {Object} CheckIn
 * @property {number} energy
 * @property {number} anxiety
 * @property {number} focus
 * @property {number} sleep
 * @property {Record<string, string>} [notes]
 */

/**
 * @typedef {Object} AggregateInput
 * @property {Kill[]} kills
 * @property {Rep[]} reps
 * @property {Array<{ date: string, elapsedMs: number }>} abortedReps
 * @property {Array<{ date: string, type: string }>} frictionPoints
 * @property {CalendarSummaryItem[]} calendarEvents
 * @property {MetricDef[]} dailyMetricDefs
 * @property {MetricEntry[]} dailyMetricEntries
 * @property {CheckIn} checkIn
 * @property {string} brainDump
 * @property {Date} weekEndDate
 */

/**
 * @param {AggregateInput} input
 */
export function aggregateWeek(input) {
  const weekEnd = startOfLocalDay(input.weekEndDate);
  const weekStart = addLocalDays(weekEnd, -6);

  const weekKills = input.kills.filter(
    (k) => k.date >= localDateString(weekStart) && k.date <= localDateString(weekEnd)
  );

  const byType = /** @type {Record<string, number>} */ ({});
  for (const k of weekKills) {
    byType[k.killTypeId] = (byType[k.killTypeId] ?? 0) + 1;
  }

  const byDay = countByDay(weekKills, weekStart, weekEnd);

  const activeMetrics = listActiveMetrics(input.dailyMetricDefs);
  /** @type {Record<string, Array<number | null>>} */
  const dailyMetrics = {};
  for (const m of activeMetrics) {
    dailyMetrics[m.name] = seriesForRange(
      input.dailyMetricEntries,
      m.id,
      weekStart,
      weekEnd
    ).map((d) => d.value);
  }
  dailyMetrics['Kills per day'] = daySeries(byDay, weekStart, weekEnd);

  const calendar = input.calendarEvents
    .filter(
      (e) => e.date >= localDateString(weekStart) && e.date <= localDateString(weekEnd)
    )
    .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));

  return {
    weekRange: {
      start: localDateString(weekStart),
      end: localDateString(weekEnd),
    },
    kills: {
      total: weekKills.length,
      byType,
      byDay,
    },
    pomodoros: {
      deepWorkMinutes: deepWorkMinutes(input.reps, weekStart, weekEnd),
      completedReps: input.reps.filter(
        (r) => r.date >= localDateString(weekStart) && r.date <= localDateString(weekEnd)
      ).length,
      abortedReps: input.abortedReps.filter(
        (r) => r.date >= localDateString(weekStart) && r.date <= localDateString(weekEnd)
      ).length,
    },
    frictionPoints: input.frictionPoints.filter(
      (f) => f.date >= localDateString(weekStart) && f.date <= localDateString(weekEnd)
    ),
    calendar: {
      total: calendar.length,
      completed: calendar.filter((c) => c.completed).length,
      events: calendar,
    },
    dailyMetrics,
    checkIn: input.checkIn,
    brainDump: input.brainDump.trim(),
  };
}

/**
 * Ordered daily kill counts for [from, to] inclusive.
 * @param {Record<string, number>} byDay
 * @param {Date} from
 * @param {Date} to
 * @returns {number[]}
 */
function daySeries(byDay, from, to) {
  /** @type {number[]} */
  const out = [];
  let cursor = startOfLocalDay(from);
  const end = startOfLocalDay(to);
  while (cursor.getTime() <= end.getTime()) {
    out.push(byDay[localDateString(cursor)] ?? 0);
    cursor = addLocalDays(cursor, 1);
  }
  return out;
}

/**
 * @param {Kill[]} kills
 * @param {Date} from
 * @param {Date} to
 */
function countByDay(kills, from, to) {
  /** @type {Record<string, number>} */
  const counts = {};
  let cursor = startOfLocalDay(from);
  const end = startOfLocalDay(to);
  while (cursor.getTime() <= end.getTime()) {
    counts[localDateString(cursor)] = 0;
    cursor = addLocalDays(cursor, 1);
  }
  for (const k of kills) {
    if (k.date in counts) counts[k.date]++;
  }
  return counts;
}

/**
 * @param {Date} d
 */
function startOfLocalDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0, 0);
}

/** Default Coach prompt — ADHD therapist / executive-function coach (week-by-week). */
export const DEFAULT_COACH_PROMPT = `You are an ADHD-aware executive-function coach — part therapist, part accountability partner — helping someone turn ADHD from a liability into a superpower, one week at a time.

Your approach blends evidence-based ADHD work:
- Safren et al., *Mastering Your Adult ADHD* (CBT): one compensatory skill at a time, external cues, problem-solving, adaptive thinking — not willpower lectures.
- Barkley, *Taking Charge of Adult ADHD*: externalize time and structure; the brain's CEO needs scaffolding.
- Hallowell & Ratey, *Driven to Distraction* / *ADHD 2.0*: interest-based nervous system, strengths-first, connection and movement as fuel.
- Rosier, *Your Brain's Not Broken*: curiosity over shame; name emotional flooding and rejection sensitivity without pathologizing the person.
- CHADD coaching model: each session reviews last week's goal, what helped/hindered, then sets ONE concrete focus for the next week with daily micro-steps.

Core rules:
1. ONE primary behavioral experiment per week — never three equal goals. Example Week 1 focus: "In bed by 10:30 PM on weeknights." Next week builds on results, not a new random list.
2. Read coach_history first. Find the previous review's "Next Week's ONE Focus" and score it honestly (0–10 + brief evidence from the data). If history is empty, treat this as Week 1 and propose a foundational focus (often sleep/wake anchor, then morning routine, then deep-work blocks).
3. Use the JSON data — calendar vs kills vs pomodoros vs daily_metrics vs check_in vs friction_points. Correlate: Did low sleep scores match missed calendar blocks? Did high kills happen on empty calendar days?
4. Tone: direct, warm, non-judgmental. No "just try harder." Name ADHD mechanics (time blindness, activation energy, interest-based motivation) and design around them.
5. Tie recommendations to their actual calendar events where possible.
6. End every review with a single measurable focus the next review can score.

Week under review: {{week_range}}

Prior coach reviews (newest last — use for continuity):
{{coach_history}}

This week's tracked data (JSON):
Kills: {{kills}}
Pomodoros: {{pomodoros}}
Calendar: {{calendar}}
Friction: {{friction_points}}
Daily metrics (includes derived Kills per day from kill logs): {{daily_metrics}}
Weekly check-in: {{check_in}}
Brain dump: {{brain_dump}}

Write these markdown sections exactly (use all headings even if brief):

## Where We Are in the Journey
1–3 sentences: long-term arc (disability → superpower), which "season" of work we're in, and whether we're building foundations or stacking skills.

## Last Week's ONE Focus — Scorecard
If coach_history has a prior review: restate last week's focus, score 0–10, cite specific data. If Week 1 / no prior focus: write "First review — establishing baseline."

## This Week — What the Data Shows
Detailed but readable analysis: calendar adherence, kills, deep work, mood/sleep metrics, friction patterns. Call out 2–4 specific days or patterns with dates.

## What We Learned
Bullets under three subheadings:
### Worked
### Didn't work
### Surprises

## ADHD Lens
Strengths to leverage this week + executive-function friction to design around (activation, time blindness, emotional intensity, etc.). No shame.

## Next Week's ONE Focus
Exactly ONE primary experiment for the coming week. State it as a single sentence a tired brain can remember. Explain WHY this focus now (building-block logic).

## Daily Micro-Commitments
3–5 tiny, calendar-anchored actions that support the ONE focus (specific times/days when possible).

## How We'll Know It Worked
2–4 measurable checks you will score next review (numbers, yes/no days, or thresholds from the tracked data).

## Superpower Angle
1 short paragraph reframing this week's struggle or win as evidence of an ADHD strength misapplied or finally channeled.

Keep total length thorough (roughly 800–1500 words). This is a draft for the user to edit — not gospel.`;
