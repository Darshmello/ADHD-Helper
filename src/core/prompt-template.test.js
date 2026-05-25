// @ts-check
import { describe, it, expect } from 'vitest';
import { substitute } from './prompt-template.js';

describe('substitute smoke', () => {
  it('replaces placeholders with JSON for objects', () => {
    const out = substitute('Cal: {{calendar}} Dump: {{brain_dump}}', {
      calendar: { total: 2 },
      brain_dump: 'hello',
    });
    expect(out).toContain('"total": 2');
    expect(out).toContain('Dump: hello');
  });
});
