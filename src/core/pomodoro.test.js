// @ts-check
import { describe, it, expect } from 'vitest';
import {
  startRep,
  tickSession,
  finishSession,
  abortSession,
  deepWorkMinutes,
  DEFAULT_CONFIG,
} from './pomodoro.js';

const MS = 1000;
const MIN = 60 * MS;

/** Fixed epoch for deterministic tests. */
const T0 = new Date(2026, 4, 25, 10, 0, 0, 0).getTime();

/** @param {number} offsetMs */
function at(offsetMs) {
  return new Date(T0 + offsetMs);
}

/** 25s work / 5s break — fast tests via fractional minutes. */
const CFG_25S_5S = { workMinutes: 25 / 60, breakMinutes: 5 / 60 };

describe('DEFAULT_CONFIG', () => {
  it('defaults to 25 / 5 minutes', () => {
    expect(DEFAULT_CONFIG.workMinutes).toBe(25);
    expect(DEFAULT_CONFIG.breakMinutes).toBe(5);
  });
});

describe('startRep', () => {
  it('creates a work-phase session anchored to now', () => {
    const session = startRep(DEFAULT_CONFIG, at(0));
    expect(session.phase).toBe('work');
    expect(session.startedAt).toBe(T0);
    expect(session.phaseStartedAt).toBe(T0);
    expect(session.workMs).toBe(25 * MIN);
    expect(session.breakMs).toBe(5 * MIN);
    expect(typeof session.id).toBe('string');
  });
});

describe('tickSession', () => {
  it('at t=10s into a 25s work block, remaining is 15s', () => {
    const session = startRep(CFG_25S_5S, at(0));
    const ticked = tickSession(session, at(10 * MS));
    expect(ticked.elapsedPhaseMs).toBe(10 * MS);
    expect(ticked.remainingMs).toBe(15 * MS);
    expect(ticked.isPhaseComplete).toBe(false);
  });

  it('at t=workMs, work phase is complete', () => {
    const session = startRep(CFG_25S_5S, at(0));
    const ticked = tickSession(session, at(25 * MS));
    expect(ticked.remainingMs).toBe(0);
    expect(ticked.isPhaseComplete).toBe(true);
  });

  it('background tab: jumping from t=0 to t=workMs without intermediate ticks is identical', () => {
    const session = startRep(CFG_25S_5S, at(0));
    const continuous = tickSession(session, at(10 * MS));
    const jumped = tickSession(session, at(25 * MS));
    expect(jumped.remainingMs).toBe(0);
    expect(jumped.isPhaseComplete).toBe(true);
    expect(continuous.remainingMs).toBe(15 * MS);
  });

  it('during break phase, remaining counts down from breakMs', () => {
    const session = startRep(CFG_25S_5S, at(0));
    const { nextPhase } = finishSession(session, at(25 * MS));
    expect(nextPhase).not.toBeNull();
    expect(nextPhase?.phase).toBe('break');

    const breakPhase = /** @type {import('./pomodoro.js').Session} */ (nextPhase);
    const midBreak = tickSession(breakPhase, at(28 * MS));
    expect(midBreak.remainingMs).toBe(2 * MS);
    expect(midBreak.isPhaseComplete).toBe(false);

    const breakDone = tickSession(breakPhase, at(30 * MS));
    expect(breakDone.remainingMs).toBe(0);
    expect(breakDone.isPhaseComplete).toBe(true);
  });
});

describe('finishSession', () => {
  it('completing work produces a Rep and a break-phase session', () => {
    const session = startRep(CFG_25S_5S, at(0));
    const { rep, nextPhase } = finishSession(session, at(25 * MS));
    expect(rep).not.toBeNull();
    expect(rep?.startedAt).toBe(T0);
    expect(rep?.endedAt).toBe(T0 + 25 * MS);
    expect(rep?.durationMs).toBe(25 * MS);
    expect(rep?.configuredWorkMs).toBe(25 * MS);
    expect(rep?.date).toBe('2026-05-25');
    expect(nextPhase?.phase).toBe('break');
    expect(nextPhase?.phaseStartedAt).toBe(T0 + 25 * MS);
  });

  it('completing break returns no Rep and no next phase', () => {
    const session = startRep(CFG_25S_5S, at(0));
    const { nextPhase: breakPhase } = finishSession(session, at(25 * MS));
    const result = finishSession(
      /** @type {NonNullable<typeof breakPhase>} */ (breakPhase),
      at(30 * MS)
    );
    expect(result.rep).toBeNull();
    expect(result.nextPhase).toBeNull();
  });

  it('does not mutate the input session', () => {
    const session = startRep(CFG_25S_5S, at(0));
    const snap = JSON.stringify(session);
    finishSession(session, at(25 * MS));
    expect(JSON.stringify(session)).toBe(snap);
  });
});

describe('abortSession', () => {
  it('aborting halfway produces an aborted-rep with elapsed time', () => {
    const session = startRep(CFG_25S_5S, at(0));
    const { abortedRep } = abortSession(session, at(12 * MS));
    expect(abortedRep.startedAt).toBe(T0);
    expect(abortedRep.abortedAt).toBe(T0 + 12 * MS);
    expect(abortedRep.elapsedMs).toBe(12 * MS);
    expect(abortedRep.configuredWorkMs).toBe(25 * MS);
    expect(abortedRep.date).toBe('2026-05-25');
  });

  it('cannot abort a break phase', () => {
    const session = startRep(CFG_25S_5S, at(0));
    const { nextPhase } = finishSession(session, at(25 * MS));
    expect(() =>
      abortSession(/** @type {NonNullable<typeof nextPhase>} */ (nextPhase), at(28 * MS))
    ).toThrow(/work phase/i);
  });
});

describe('deepWorkMinutes', () => {
  /** @type {import('./pomodoro.js').Rep[]} */
  const reps = [
    {
      id: 'r1',
      date: '2026-05-24',
      startedAt: T0 - 86_400_000,
      endedAt: T0 - 86_400_000 + 25 * MIN,
      durationMs: 25 * MIN,
      configuredWorkMs: 25 * MIN,
    },
    {
      id: 'r2',
      date: '2026-05-25',
      startedAt: T0,
      endedAt: T0 + 25 * MIN,
      durationMs: 25 * MIN,
      configuredWorkMs: 25 * MIN,
    },
    {
      id: 'r3',
      date: '2026-05-25',
      startedAt: T0 + 30 * MIN,
      endedAt: T0 + 55 * MIN,
      durationMs: 25 * MIN,
      configuredWorkMs: 25 * MIN,
    },
    {
      id: 'r4',
      date: '2026-05-26',
      startedAt: T0 + 86_400_000,
      endedAt: T0 + 86_400_000 + 10 * MIN,
      durationMs: 10 * MIN,
      configuredWorkMs: 25 * MIN,
    },
  ];

  it('returns 0 for empty reps', () => {
    expect(deepWorkMinutes([], at(0), at(0))).toBe(0);
  });

  it('sums only completed reps within the inclusive date range', () => {
    const from = at(0);
    const to = at(0);
    expect(deepWorkMinutes(reps, from, to)).toBe(50);
  });

  it('includes partial minutes by flooring total ms', () => {
    /** @type {import('./pomodoro.js').Rep[]} */
    const partial = [
      {
        id: 'p',
        date: '2026-05-25',
        startedAt: T0,
        endedAt: T0 + 90 * MS,
        durationMs: 90 * MS,
        configuredWorkMs: 25 * MIN,
      },
    ];
    expect(deepWorkMinutes(partial, at(0), at(0))).toBe(1);
  });

  it('excludes reps outside the range', () => {
    const from = new Date(2026, 4, 24, 12, 0, 0);
    const to = new Date(2026, 4, 24, 12, 0, 0);
    expect(deepWorkMinutes(reps, from, to)).toBe(25);
  });
});

describe('module hygiene', () => {
  it('tickSession does not mutate the input session', () => {
    const session = startRep(CFG_25S_5S, at(0));
    const snap = JSON.stringify(session);
    tickSession(session, at(5000));
    expect(JSON.stringify(session)).toBe(snap);
  });
});
