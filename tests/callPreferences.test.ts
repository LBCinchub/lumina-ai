// Call consent and number handling: numbers are canonicalised, consent is
// explicit, and a bad number changes nothing.
import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  normalizePhoneNumber, callPreferenceView, updateCallPreferences,
} from '../base44/shared/callPreferences.ts';

const user = { email: 'ada@example.com', id: 'u1' };

function fakeDb(initial = []) {
  const rows = [...initial];
  let seq = 0;
  return {
    rows,
    entities: {
      CallPreference: {
        filter: async (q) => rows.filter((r) => r.owner_email === q.owner_email),
        create: async (data) => {
          const rec = { id: `id${++seq}`, ...data };
          rows.push(rec);
          return rec;
        },
        update: async (id, data) => {
          const i = rows.findIndex((r) => r.id === id);
          rows[i] = { ...rows[i], ...data };
          return rows[i];
        },
      },
    },
  };
}

test('numbers are stored in one canonical form', () => {
  assert.equal(normalizePhoneNumber('+1 (415) 555-0123'), '+14155550123');
  assert.equal(normalizePhoneNumber('4155550123'), '+4155550123');
  assert.equal(normalizePhoneNumber('not a number'), null);
  assert.equal(normalizePhoneNumber('+1'), null);
  assert.equal(normalizePhoneNumber(undefined), null);
});

test('consent defaults to off', () => {
  assert.deepEqual(callPreferenceView(null), { consent_to_ai_disclosure: false, callback_number: '', changed_at: null });
});

test('consent and a number are saved for the owner only', async () => {
  const db = fakeDb();
  const { settings } = await updateCallPreferences(db, user, {
    consent_to_ai_disclosure: true,
    callback_number: '+1 (415) 555-0123',
  });
  assert.equal(settings.consent_to_ai_disclosure, true);
  assert.equal(settings.callback_number, '+14155550123');
  assert.equal(db.rows.length, 1);
  assert.equal(db.rows[0].owner_email, user.email);
});

test('a bad number is refused and nothing is written', async () => {
  const db = fakeDb();
  const result = await updateCallPreferences(db, user, { callback_number: 'call me maybe' });
  assert.match(result.error, /international format/i);
  assert.equal(db.rows.length, 0);
});

test('consent can be turned back off', async () => {
  const db = fakeDb([{ id: 'id9', owner_email: user.email, consent_to_ai_disclosure: true, callback_number: '' }]);
  const { settings } = await updateCallPreferences(db, user, { consent_to_ai_disclosure: false });
  assert.equal(settings.consent_to_ai_disclosure, false);
});