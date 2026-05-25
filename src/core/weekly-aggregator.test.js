// @ts-check
import { describe, it, expect } from 'vitest';
import { aggregateWeek } from './weekly-aggregator.js';

describe('aggregateWeek smoke', () => {
  it('builds calendar-forward payload for the LLM', () => {
    const weekEnd = new Date(2026, 4, 25, 12, 0, 0);
    const payload = aggregateWeek({
      kills: [{ id: 'k1', killTypeId: 'walk-away', date: '2026-05-25', loggedAt: 1 }],
      reps: [],
      abortedReps: [],
      frictionPoints: [],
      calendarEvents: [
        {
          date: '2026-05-25',
          summary: 'Deep work block',
          time: '10:00',
          completed: true,
        },
        {
          date: '2026-05-24',
          summary: 'Lab',
          time: '14:00',
          completed: false,
        },
      ],
      dailyMetricDefs: [],
      dailyMetricEntries: [],
      checkIn: { energy: 3, anxiety: 4, focus: 2, sleep: 3 },
      brainDump: 'Felt scattered mid-week.',
      weekEndDate: weekEnd,
    });

    expect(payload.calendar.total).toBe(2);
    expect(payload.calendar.completed).toBe(1);
    expect(payload.kills.total).toBe(1);
    expect(payload.kills.byDay['2026-05-25']).toBe(1);
    expect(payload.dailyMetrics['Kills per day']).toEqual([
      0, 0, 0, 0, 0, 0, 1,
    ]);
    expect(payload.brainDump).toContain('scattered');
  });
});
