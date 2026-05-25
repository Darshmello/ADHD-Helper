// @ts-check
/**
 * @file Day-Before Planner UI — morning warning, today's plan, evening form.
 */
import { db } from '../storage/db.js';
import {
  seedEmptyPlan,
  planForDate,
  needsMorningWarning,
  isPlanningTime,
  nextPlanDate,
  toggleTarget,
} from '../core/day-plan.js';

/** @typedef {import('../core/day-plan.js').DayPlan} DayPlan */

const PLANS_STORE = 'day_plans';
const FRICTION_STORE = 'friction_points';
const MISSED_PLAN_TYPE = 'missed-day-plan';

/**
 * @param {HTMLElement} container
 */
export async function renderDayPlan(container) {
  const handle = await db();
  const now = new Date();
  const plans = /** @type {DayPlan[]} */ (await handle.query(PLANS_STORE));
  const todayPlan = planForDate(plans, now);
  const warn = needsMorningWarning(now, plans);
  const planning = isPlanningTime(now);
  const tomorrow = nextPlanDate(now);
  const tomorrowPlan = planForDate(plans, tomorrow);

  if (warn) {
    await logMissedPlanFriction(handle, now);
  }

  container.innerHTML = `
    ${warn ? renderWarning() : ''}
    ${todayPlan ? renderTodayPlan(todayPlan) : ''}
    ${planning || tomorrowPlan ? renderEveningForm(tomorrow, tomorrowPlan, planning) : ''}
  `;

  /** @type {DayPlan | null} */
  let localTodayPlan = todayPlan ? { ...todayPlan, targets: [...todayPlan.targets] } : null;

  container.addEventListener('click', async (e) => {
    const target = /** @type {HTMLElement | null} */ (
      e.target instanceof Element ? e.target.closest('[data-action]') : null
    );
    if (!target || !container.contains(target)) return;
    const action = target.getAttribute('data-action');

    if (action === 'dismiss-warning') {
      container.querySelector('.day-plan-warning')?.remove();
    } else if (action === 'toggle-target') {
      if (!localTodayPlan) return;
      const idx = Number(target.getAttribute('data-index'));
      if (Number.isNaN(idx)) return;
      localTodayPlan = toggleTarget(localTodayPlan, idx);
      await handle.put(PLANS_STORE, localTodayPlan);
      refreshTodayCheckboxes(container, localTodayPlan);
    } else if (action === 'save-tomorrow') {
      await saveTomorrowPlan(handle, container, tomorrow);
    }
  });
}

/**
 * @param {Awaited<ReturnType<typeof db>>} handle
 * @param {Date} now
 */
async function logMissedPlanFriction(handle, now) {
  const all = /** @type {Array<{ id: string, date: string, type: string }>} */ (
    await handle.query(FRICTION_STORE)
  );
  const todayStr = localDateString(now);
  if (all.some((f) => f.type === MISSED_PLAN_TYPE && f.date === todayStr)) return;
  await handle.put(FRICTION_STORE, {
    id: makeId(),
    date: todayStr,
    type: MISSED_PLAN_TYPE,
    loggedAt: now.getTime(),
  });
}

function renderWarning() {
  return `
    <section class="card day-plan-warning" role="alert">
      <div class="day-plan-warning-body">
        <strong>You skipped last night's plan.</strong>
        <p class="muted">Set tonight's plan after 6pm so tomorrow starts without thinking.</p>
      </div>
      <button type="button" class="ghost-btn" data-action="dismiss-warning">Dismiss</button>
    </section>
  `;
}

/**
 * @param {DayPlan} plan
 */
function renderTodayPlan(plan) {
  const nonEmpty = plan.targets.filter((t) => t.text.trim().length > 0);
  if (nonEmpty.length === 0) return '';
  return `
    <section class="card day-plan-today" aria-labelledby="day-plan-today-heading">
      <h2 id="day-plan-today-heading">Today's plan</h2>
      <p class="muted day-plan-hint">Locked in last night. Check things off as you go.</p>
      <ul class="day-plan-targets">
        ${plan.targets
          .map((t, i) => {
            if (!t.text.trim()) return '';
            return `
              <li class="day-plan-target${t.done ? ' done' : ''}">
                <label>
                  <input
                    type="checkbox"
                    data-action="toggle-target"
                    data-index="${i}"
                    ${t.done ? 'checked' : ''}
                  />
                  <span>${escapeHtml(t.text)}</span>
                </label>
              </li>`;
          })
          .join('')}
      </ul>
      ${
        plan.subItems.length > 0
          ? `<details class="day-plan-subitems">
              <summary>Sub-items (${plan.subItems.length})</summary>
              <ul>
                ${plan.subItems
                  .map((s) => `<li>${escapeHtml(s)}</li>`)
                  .join('')}
              </ul>
            </details>`
          : ''
      }
    </section>
  `;
}

/**
 * @param {string} servedDate
 * @param {DayPlan | null} existing
 * @param {boolean} isOpenNow
 */
function renderEveningForm(servedDate, existing, isOpenNow) {
  const t1 = existing?.targets[0]?.text ?? '';
  const t2 = existing?.targets[1]?.text ?? '';
  const t3 = existing?.targets[2]?.text ?? '';
  const subs = existing?.subItems.join('\n') ?? '';
  return `
    <section class="card day-plan-evening" aria-labelledby="day-plan-evening-heading">
      <h2 id="day-plan-evening-heading">Plan for ${escapeHtml(servedDate)}</h2>
      <p class="muted day-plan-hint">
        ${
          isOpenNow
            ? 'Set tomorrow\'s 3 primary targets. Future-you wakes up without deciding.'
            : 'Evening planner opens at 6pm. You can still edit any saved plan.'
        }
      </p>

      <div class="day-plan-form">
        <div class="form-row">
          <label>Target 1
            <input type="text" class="day-plan-target-input" data-target-index="0" value="${escapeAttr(t1)}" placeholder="The hardest thing first." />
          </label>
        </div>
        <div class="form-row">
          <label>Target 2
            <input type="text" class="day-plan-target-input" data-target-index="1" value="${escapeAttr(t2)}" />
          </label>
        </div>
        <div class="form-row">
          <label>Target 3
            <input type="text" class="day-plan-target-input" data-target-index="2" value="${escapeAttr(t3)}" />
          </label>
        </div>
        <div class="form-row">
          <label>Sub-items <span class="muted">(one per line, optional)</span>
            <textarea class="day-plan-subitems-input" rows="3">${escapeHtml(subs)}</textarea>
          </label>
        </div>
        <div class="row">
          <button type="button" class="primary-btn" data-action="save-tomorrow">
            ${existing ? 'Update plan' : 'Save plan'}
          </button>
          <p class="day-plan-status" hidden></p>
        </div>
      </div>
    </section>
  `;
}

/**
 * @param {Awaited<ReturnType<typeof db>>} handle
 * @param {HTMLElement} container
 * @param {string} servedDate
 */
async function saveTomorrowPlan(handle, container, servedDate) {
  const inputs = container.querySelectorAll('.day-plan-target-input');
  const targets = Array.from(inputs).map((el) => {
    const input = /** @type {HTMLInputElement} */ (el);
    return { text: input.value.trim(), done: false };
  });
  const subsArea = /** @type {HTMLTextAreaElement | null} */ (
    container.querySelector('.day-plan-subitems-input')
  );
  const subItems = (subsArea?.value ?? '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

  const plan = {
    ...seedEmptyPlan(servedDate),
    targets,
    subItems,
    createdAt: Date.now(),
  };
  await handle.put(PLANS_STORE, plan);

  const status = /** @type {HTMLElement | null} */ (
    container.querySelector('.day-plan-status')
  );
  if (status) {
    status.hidden = false;
    status.textContent = 'Saved. Done thinking.';
    status.className = 'day-plan-status success';
  }
}

/**
 * @param {HTMLElement} container
 * @param {DayPlan} plan
 */
function refreshTodayCheckboxes(container, plan) {
  for (const li of container.querySelectorAll('.day-plan-target')) {
    const cb = /** @type {HTMLInputElement | null} */ (
      li.querySelector('input[data-action="toggle-target"]')
    );
    if (!cb) continue;
    const idx = Number(cb.getAttribute('data-index'));
    const target = plan.targets[idx];
    if (!target) continue;
    cb.checked = target.done;
    li.classList.toggle('done', target.done);
  }
}

/**
 * @param {Date} d
 */
function localDateString(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * @returns {string}
 */
function makeId() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return Math.random().toString(36).slice(2);
}

/**
 * @param {unknown} s
 */
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return c;
    }
  });
}

/**
 * @param {unknown} s
 */
function escapeAttr(s) {
  return escapeHtml(s);
}
