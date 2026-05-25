// @ts-check
/**
 * @file Home route — Day Plan, Kill Tracker, Calendar, Weekly Review,
 * Daily Check-in, Pomodoro.
 *
 * The outer `<header class="app-header">` lives in main.js; this only
 * fills the routed `<main>` region.
 */
import { renderDayPlan } from './day-plan.js';
import { renderKillTracker } from './kill-grid.js';
import { renderCalendarSection } from './calendar.js';
import { renderWeeklyReview } from './weekly-review.js';
import { renderDailyCheckin } from './daily-checkin.js';
import { renderPomodoro } from './pomodoro.js';

/**
 * @param {HTMLElement} root
 */
export async function renderHome(root) {
  root.innerHTML = `
    <div id="day-plan-root"></div>
    <div id="kill-tracker-root"></div>
    <div id="calendar-root"></div>
    <div id="weekly-review-root"></div>
    <div id="daily-checkin-root"></div>
    <div id="pomodoro-root"></div>
  `;

  const slots = /** @type {Record<string, HTMLElement>} */ ({
    dayPlan: /** @type {HTMLElement} */ (root.querySelector('#day-plan-root')),
    kills: /** @type {HTMLElement} */ (root.querySelector('#kill-tracker-root')),
    calendar: /** @type {HTMLElement} */ (root.querySelector('#calendar-root')),
    review: /** @type {HTMLElement} */ (root.querySelector('#weekly-review-root')),
    checkin: /** @type {HTMLElement} */ (root.querySelector('#daily-checkin-root')),
    pomo: /** @type {HTMLElement} */ (root.querySelector('#pomodoro-root')),
  });

  await renderDayPlan(slots.dayPlan);
  await renderKillTracker(slots.kills);
  await renderCalendarSection(slots.calendar);
  await renderWeeklyReview(slots.review);
  await renderDailyCheckin(slots.checkin);
  await renderPomodoro(slots.pomo);
}
