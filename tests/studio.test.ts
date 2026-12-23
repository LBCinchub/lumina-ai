import { test, expect } from 'vitest';
import { DEFAULT_VOICE, ALL_VOICES, VOICE_GROUPS } from '../src/lib/lbcVoice.js';
test('warm lady voice nova is default, women/men groups exist', () => {
  expect(DEFAULT_VOICE).toBe('nova');
  expect(ALL_VOICES).toContain('onyx');
  expect(VOICE_GROUPS.map(g=>g.label)).toEqual(['Women / Feminine','Men / Masculine','Neutral']);
});
