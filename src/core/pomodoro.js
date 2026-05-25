// @ts-check
/**
 * @file Pomodoro engine — pure wall-clock state machine.
 *
 * No setInterval / setTimeout. The UI polls tickSession(session, now) on
 * requestAnimationFrame or visibility change; accuracy comes from Date deltas.
 *
 * Cycle: work → (finishSession) → break → (finishSession) → done.
 * Abort during work → abortedRep (Friction Point in the UI layer).
 */

/** @typedef {{ workMinutes: number, breakMinutes: number }} PomodoroConfig */

/**
 * @typedef {Object} Session
 * @property {string} id
 * @property {'work' | 'break'} phase
 * @property {number} startedAt       ms — when the work interval began
 * @property {number} phaseStartedAt  ms — when the current phase began
 * @property {number} workMs
 * @property {number} breakMs
 */

/**
 * @typedef {Session & {
 *   remainingMs: number,
 *   elapsedPhaseMs: number,
 *   phaseDurationMs: number,
 *   isPhaseComplete: boolean,
 * }} TickedSession
 */

/**
 * @typedef {Object} Rep
 * @property {string} id
 * @property {string} date            'YYYY-MM-DD' local
 * @property {number} startedAt
 * @property {number} endedAt
 * @property {number} durationMs       actual completed work ms
 * @property {number} configuredWorkMs
 */

/**
 * @typedef {Object} AbortedRep
 * @property {string} id
 * @property {string} date
 * @property {number} startedAt
 * @property {number} abortedAt
 * @property {number} elapsedMs
 * @property {number} configuredWorkMs
 */

export const DEFAULT_CONFIG = Object.freeze({
  workMinutes: 25,
  breakMinutes: 5,
});

/**
 * Begin a new work-phase session.
 * @param {PomodoroConfig} config
 * @param {Date} now
 * @returns {Session}
 */
export function startRep(config, now) {
  const t = now.getTime();
  const workMs = minutesToMs(config.workMinutes);
  const breakMs = minutesToMs(config.breakMinutes);
  return {
    id: makeId(),
    phase: 'work',
    startedAt: t,
    phaseStartedAt: t,
    workMs,
    breakMs,
  };
}

/**
 * Compute remaining time from wall clock. Pure; does not mutate `session`.
 * @param {Session} session
 * @param {Date} now
 * @returns {TickedSession}
 */
export function tickSession(session, now) {
  const phaseDurationMs = session.phase === 'work' ? session.workMs : session.breakMs;
  const elapsedPhaseMs = Math.max(0, now.getTime() - session.phaseStartedAt);
  const remainingMs = Math.max(0, phaseDurationMs - elapsedPhaseMs);
  return {
    ...session,
    elapsedPhaseMs,
    remainingMs,
    phaseDurationMs,
    isPhaseComplete: remainingMs === 0,
  };
}

/**
 * Finalize the current phase.
 *   - Work complete → Rep + break session.
 *   - Break complete → null / null (cycle done).
 *
 * @param {Session} session
 * @param {Date} now
 * @returns {{ rep: Rep | null, nextPhase: Session | null }}
 */
export function finishSession(session, now) {
  const ticked = tickSession(session, now);

  if (session.phase === 'work') {
    const endedAt = session.phaseStartedAt + session.workMs;
    /** @type {Rep} */
    const rep = {
      id: makeId(),
      date: localDateString(new Date(session.startedAt)),
      startedAt: session.startedAt,
      endedAt,
      durationMs: session.workMs,
      configuredWorkMs: session.workMs,
    };
    /** @type {Session} */
    const nextPhase = {
      ...session,
      phase: 'break',
      phaseStartedAt: endedAt,
    };
    return { rep, nextPhase };
  }

  if (session.phase === 'break') {
    if (!ticked.isPhaseComplete) {
      throw new Error('Break phase is not complete yet');
    }
    return { rep: null, nextPhase: null };
  }

  throw new Error(`Unknown phase: ${session.phase}`);
}

/**
 * Abort an in-progress work phase. Only valid during work.
 * @param {Session} session
 * @param {Date} now
 * @returns {{ abortedRep: AbortedRep }}
 */
export function abortSession(session, now) {
  if (session.phase !== 'work') {
    throw new Error('Can only abort during the work phase');
  }
  const t = now.getTime();
  const elapsedMs = Math.max(0, t - session.phaseStartedAt);
  /** @type {AbortedRep} */
  const abortedRep = {
    id: makeId(),
    date: localDateString(new Date(session.startedAt)),
    startedAt: session.startedAt,
    abortedAt: t,
    elapsedMs,
    configuredWorkMs: session.workMs,
  };
  return { abortedRep };
}

/**
 * Sum completed Deep Work minutes for Reps whose local `date` falls in
 * [fromDate, toDate] inclusive.
 *
 * @param {Rep[]} reps
 * @param {Date} fromDate
 * @param {Date} toDate
 * @returns {number}
 */
export function deepWorkMinutes(reps, fromDate, toDate) {
  const from = localDateString(fromDate);
  const to = localDateString(toDate);
  let totalMs = 0;
  for (const rep of reps) {
    if (rep.date >= from && rep.date <= to) {
      totalMs += rep.durationMs;
    }
  }
  return Math.floor(totalMs / 60_000);
}

// --- internals -------------------------------------------------------------

/**
 * @param {number} minutes
 * @returns {number}
 */
function minutesToMs(minutes) {
  return Math.round(minutes * 60_000);
}

/**
 * @param {Date} d
 * @returns {string}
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
  return (
    Date.now().toString(36) +
    '-' +
    Math.random().toString(36).slice(2) +
    Math.random().toString(36).slice(2)
  );
}
