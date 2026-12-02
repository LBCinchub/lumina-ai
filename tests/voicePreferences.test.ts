// Voice preference resolution: a saved voice when the device has it, the
// warmest available English voice otherwise, and a sane speed range.
import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  clampRate, pickVoice, voicePlan, englishVoices, DEFAULT_RATE, RATE_MIN, RATE_MAX,
} from '../src/lib/voicePreferences.js';

const v = (name, lang) => ({ name, lang });

test('speed is clamped to a natural range', () => {
  assert.equal(clampRate(0.95), 0.95);
  assert.equal(clampRate(5), RATE_MAX);
  assert.equal(clampRate(0.1), RATE_MIN);
  assert.equal(clampRate('nonsense'), DEFAULT_RATE);
});

test('a saved voice wins when this device has it', () => {
  const voices = [v('Google UK English Male', 'en-GB'), v('Samantha', 'en-US')];
  assert.equal(pickVoice(voices, 'Google UK English Male').name, 'Google UK English Male');
});

test('a missing saved voice falls back to a warm English voice and says so', () => {
  const voices = [v('Anna', 'de-DE'), v('Samantha', 'en-US')];
  const plan = voicePlan(voices, { voiceName: 'Serena', rate: 0.9 });
  assert.equal(plan.voice.name, 'Samantha');
  assert.equal(plan.fellBack, true);
  assert.equal(plan.rate, 0.9);
});

test('with no English voice installed, something is still chosen', () => {
  assert.equal(pickVoice([v('Anna', 'de-DE')]).name, 'Anna');
  assert.equal(pickVoice([]), null);
});

test('the picker only offers English voices', () => {
  const list = englishVoices([v('A', 'en-GB'), v('B', 'fr-FR'), v('C', 'en-US')]);
  assert.deepEqual(list.map((x) => x.name), ['A', 'C']);
});