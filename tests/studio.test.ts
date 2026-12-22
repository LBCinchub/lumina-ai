import { test, expect } from 'vitest';
import { VOICE_STYLES, voiceStyle, loadVoicePrefs, saveVoicePrefs } from '../src/lib/voicePreferences.js';

test('voice acting styles are directed presets', () => {
  expect(VOICE_STYLES.length).toBeGreaterThanOrEqual(4);
  for (const s of VOICE_STYLES) {
    expect(s.label).toBeTruthy();
    expect(s.sample).toMatch(/LBC/);
    expect(s.pitch).toBeGreaterThan(0.5);
    expect(s.rate).toBeGreaterThan(0.5);
  }
  expect(voiceStyle('nope').id).toBe('warm');
  expect(voiceStyle('playful').label).toMatch(/playful/i);
});
