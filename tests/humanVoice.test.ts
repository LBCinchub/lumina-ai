// Clean human voice: warm default, women/men options, natural pauses.
import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  VOICE_OPTIONS, DEFAULT_OPTION, clampRate, pickVoice, voicePlan,
  englishVoices, deliveryChunks, RATE_MIN, RATE_MAX,
} from '../src/lib/humanVoice.js';

const v = (name, lang) => ({ name, lang });

test('default is the warm woman, unhurried', () => {
  assert.equal(DEFAULT_OPTION.id, 'woman-warm');
  assert.ok(DEFAULT_OPTION.rate < 0.95);
  const plan = voicePlan([v('Samantha', 'en-US')], {});
  assert.equal(plan.voice.name, 'Samantha');
  assert.equal(plan.pitch, DEFAULT_OPTION.pitch);
});

test('women and men options exist and set pitch', () => {
  assert.deepEqual(VOICE_OPTIONS.map((o) => o.id),
    ['woman-warm', 'woman-bright', 'man-calm', 'man-deep', 'presenter']);
  const plan = voicePlan([v('Daniel', 'en-GB')], { optionId: 'man-deep', rate: 0.9 });
  assert.equal(plan.voice.name, 'Daniel');
  assert.ok(plan.pitch < 0.8);
});

test('a saved voice wins; a missing one falls back warm and says so', () => {
  const voices = [v('Google UK English Male', 'en-GB'), v('Samantha', 'en-US')];
  assert.equal(pickVoice(voices, { voiceName: 'Google UK English Male' }).name, 'Google UK English Male');
  const plan = voicePlan(voices, { voiceName: 'Serena', rate: 0.9 });
  assert.equal(plan.voice.name, 'Samantha');
  assert.equal(plan.fellBack, true);
});

test('speed is clamped to a natural range', () => {
  assert.equal(clampRate(5), RATE_MAX);
  assert.equal(clampRate(0.1), RATE_MIN);
  assert.equal(clampRate('nonsense'), DEFAULT_OPTION.rate);
});

test('picker only offers English voices', () => {
  assert.deepEqual(englishVoices([v('A', 'en-GB'), v('B', 'fr-FR')]).map((x) => x.name), ['A']);
});

test('delivery breathes between sentences and clauses, lifts questions', () => {
  const chunks = deliveryChunks("Hi, I'm your LBC assistant. How can I help you today? We will take it step by step, together, and get it done right for you this evening.");
  assert.ok(chunks.length >= 3);
  assert.ok(chunks[0].pauseAfterMs >= 300);
  const question = chunks.find((c) => c.text.endsWith('?'));
  assert.ok(question.pitchDelta > 0.03);
  assert.equal(chunks[chunks.length - 1].pauseAfterMs, 0);
  assert.deepEqual(deliveryChunks(''), []);
});
