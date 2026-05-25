// @ts-check
import { describe, it, expect } from 'vitest';
import {
  needsMorningWarning,
  planForDate,
  isPlanningTime,
  nextPlanDate,
  seedEmptyPlan,
  toggleTarget,
} from './day-plan.js';

describe('day-plan smoke', () => {
  const today = new Date(2026, 4, 25, 9, 0, 0);
  const todayStr = '2026-05-25';
  const yesterdayStr = '2026-05-24';

  it('warning gate honors the 4 ISSUES cases', () => {
    expect(needsMorningWarning(today, [])).toBe(false);
    expect(
      needsMorningWarning(today, [seedEmptyPlan(todayStr, 0)])
    ).toBe(false);
    expect(
      needsMorningWarning(today, [seedEmptyPlan(yesterdayStr, 0)])
    ).toBe(false);
    expect(
      needsMorningWarning(today, [seedEmptyPlan('2026-05-20', 0)])
    ).toBe(true);
  });

  it('planForDate returns the matching plan or null', () => {
    const plan = seedEmptyPlan(todayStr, 0);
    expect(planForDate([plan], today)).toBe(plan);
    expect(planForDate([plan], yesterdayStr)).toBeNull();
  });

  it('evening planning gate flips at 6pm local', () => {
    expect(isPlanningTime(new Date(2026, 4, 25, 17, 59, 0))).toBe(false);
    expect(isPlanningTime(new Date(2026, 4, 25, 18, 0, 0))).toBe(true);
  });

  it('nextPlanDate is tomorrow regardless of clock time', () => {
    expect(nextPlanDate(new Date(2026, 4, 25, 23, 30, 0))).toBe('2026-05-26');
    expect(nextPlanDate(new Date(2026, 4, 25, 0, 30, 0))).toBe('2026-05-26');
  });

  it('toggleTarget flips done and stays pure', () => {
    const plan = seedEmptyPlan(todayStr, 0);
    const next = toggleTarget(plan, 1);
    expect(next.targets[1].done).toBe(true);
    expect(plan.targets[1].done).toBe(false);
  });
});
