import { test, expect } from 'vitest';
import { DEFAULT_OPTION, voicePlan } from '../src/lib/humanVoice.js';

test('warm human voice is the default', () => {
  expect(DEFAULT_OPTION.id).toBe('woman-warm');
  const plan = voicePlan([], {});
  expect(plan.pitch).toBe(DEFAULT_OPTION.pitch);
  expect(plan.sample).toMatch(/LBC/);
});
