import { test, expect } from 'vitest';
import { HUMAN_VOICE, voicePlan } from '../src/lib/voicePreferences.js';

test('one human voice, no style options', () => {
  expect(HUMAN_VOICE.sample).toMatch(/LBC/);
  expect(HUMAN_VOICE.pitch).toBeGreaterThan(0.9);
  expect(HUMAN_VOICE.rate).toBeGreaterThan(0.9);
  const plan = voicePlan([], {});
  expect(plan.pitch).toBe(HUMAN_VOICE.pitch);
  expect(plan.sample).toBe(HUMAN_VOICE.sample);
});
