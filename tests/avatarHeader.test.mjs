import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AVATAR_STORAGE_KEY,
  AVATAR_CHANGED_EVENT,
  isUsableAvatarUrl,
  readAvatarUrl,
  setAvatarUrl,
  subscribeAvatarUrl,
} from '../src/lib/avatarStorage.js';

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    map,
  };
}

function fakeTarget() {
  const listeners = new Map();
  return {
    addEventListener: (type, fn) => listeners.set(type, [...(listeners.get(type) || []), fn]),
    removeEventListener: (type, fn) =>
      listeners.set(type, (listeners.get(type) || []).filter((f) => f !== fn)),
    dispatchEvent: (event) => {
      (listeners.get(event.type) || []).forEach((fn) => fn(event));
      return true;
    },
  };
}

test('usable avatar urls only', () => {
  assert.equal(isUsableAvatarUrl('https://example.com/a.png'), true);
  assert.equal(isUsableAvatarUrl('data:image/png;base64,AAAA'), true);
  assert.equal(isUsableAvatarUrl(''), false);
  assert.equal(isUsableAvatarUrl(null), false);
  assert.equal(isUsableAvatarUrl('javascript:alert(1)'), false);
});

test('read on load returns saved avatar, ignores junk', () => {
  assert.equal(
    readAvatarUrl(fakeStorage({ [AVATAR_STORAGE_KEY]: 'https://x.test/a.png' })),
    'https://x.test/a.png'
  );
  assert.equal(readAvatarUrl(fakeStorage({ [AVATAR_STORAGE_KEY]: 'nope' })), '');
  assert.equal(readAvatarUrl(fakeStorage()), '');
});

test('set saves and notifies header immediately without refresh', () => {
  const storage = fakeStorage();
  const target = fakeTarget();
  const seen = [];
  const off = subscribeAvatarUrl((url) => seen.push(url), { storage, target });
  const stored = setAvatarUrl('https://x.test/me.png', { storage, target });
  assert.equal(stored, true);
  assert.equal(storage.map.get(AVATAR_STORAGE_KEY), 'https://x.test/me.png');
  assert.deepEqual(seen, ['https://x.test/me.png']);
  off();
  setAvatarUrl('https://x.test/other.png', { storage, target });
  assert.deepEqual(seen, ['https://x.test/me.png']);
});

test('large data URL quota failure still notifies for this session', () => {
  const storage = {
    getItem: () => null,
    setItem: () => { throw new Error('QuotaExceededError'); },
    removeItem: () => {},
  };
  const target = fakeTarget();
  const seen = [];
  subscribeAvatarUrl((url) => seen.push(url), { storage, target });
  const big = 'data:image/png;base64,' + 'A'.repeat(100000);
  assert.equal(setAvatarUrl(big, { storage, target }), false);
  assert.deepEqual(seen, [big]);
});

test('cross-tab storage event updates, unrelated keys ignored', () => {
  const storage = fakeStorage({ [AVATAR_STORAGE_KEY]: 'https://x.test/a.png' });
  const target = fakeTarget();
  const seen = [];
  subscribeAvatarUrl((url) => seen.push(url), { storage, target });
  target.dispatchEvent({ type: 'storage', key: 'other' });
  target.dispatchEvent({ type: 'storage', key: AVATAR_STORAGE_KEY });
  assert.deepEqual(seen, ['https://x.test/a.png']);
});

test('AppShell header and AvatarMaker are wired to shared storage', () => {
  const shell = readFileSync(new URL('../src/components/layout/AppShell.jsx', import.meta.url), 'utf8');
  const maker = readFileSync(new URL('../src/components/studio/AvatarMaker.jsx', import.meta.url), 'utf8');
  assert.match(shell, /readAvatarUrl\(\)/);
  assert.match(shell, /subscribeAvatarUrl/);
  assert.match(shell, /alt="My avatar"/);
  assert.match(shell, /<BrandLogo size=\{size\} \/>/); // fallback kept
  assert.match(maker, /setAvatarUrl\(url\)/);
  assert.equal(AVATAR_CHANGED_EVENT, 'lbc-avatar-changed');
});
