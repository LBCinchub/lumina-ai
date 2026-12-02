// The avatar's optional laugh: only clear humour, never for somber replies,
// and never more than once per interval.
import assert from 'node:assert/strict';
import { test, vi, beforeEach, afterEach } from 'vitest';
import { shouldLaugh } from '../src/lib/avatarMood.js';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000_000);
});
afterEach(() => {
  vi.useRealTimers();
});

test('a plain reply never gets a laugh', () => {
  assert.equal(shouldLaugh('Your invoice is due on the 14th.'), false);
  assert.equal(shouldLaugh(''), false);
  assert.equal(shouldLaugh(undefined), false);
});

test('a light-hearted reply gets one laugh, then the avatar settles', () => {
  vi.setSystemTime(2_000_000_000);
  assert.equal(shouldLaugh('Haha, that is a great way to put it.'), true);
  // Immediately after, no second laugh.
  assert.equal(shouldLaugh('😂 another funny one'), false);
});

test('a laugh becomes available again after the interval', () => {
  vi.setSystemTime(3_000_000_000);
  assert.equal(shouldLaugh('lol that worked'), true);
  vi.setSystemTime(3_000_000_000 + 26_000);
  assert.equal(shouldLaugh('lol that worked again'), true);
});

test('humour cues in a somber reply are ignored', () => {
  vi.setSystemTime(4_000_000_000);
  assert.equal(shouldLaugh('That joke is nothing next to the lawsuit and the debt.'), false);
});