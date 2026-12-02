import { test, expect, vi } from 'vitest';
import {
  modeGuidance, resolveMode, publicModes, isModeId, DEFAULT_MODE_ID,
} from '../base44/shared/assistantModes.ts';
import { sanitizePreferences, publicPreferences, preferencesPrompt, ensurePreferences } from '../base44/shared/chatPreferences.ts';
import { normalizeAttachments, MAX_ATTACHMENTS } from '../base44/shared/attachmentMetadata.ts';
import {
  PROVIDER_STATE, callView, listCalls, startOutgoingCall, deleteCall,
} from '../base44/shared/voiceCalls.ts';

const USER = { id: 'u1', email: 'owner@example.invalid', role: 'user' };
const OTHER = { id: 'u2', email: 'other@example.invalid', role: 'user' };

function fakeDb(rows = []) {
  let n = 0;
  const VoiceCall = {
    create: async (d) => { const r = { ...d, id: `call${++n}` }; rows.push(r); return r; },
    filter: async (q) => rows.filter((r) => (!q.owner_email || r.owner_email === q.owner_email) && (!q.id || r.id === q.id)),
    update: async (id, patch) => { const r = rows.find((x) => x.id === id); Object.assign(r, patch); return { ...r }; },
    delete: async (id) => { const i = rows.findIndex((x) => x.id === id); rows.splice(i, 1); },
  };
  return { db: { entities: { VoiceCall } }, rows };
}

test('assistant modes are a closed set with usable guidance', () => {
  expect(isModeId('strategist')).toBe(true);
  expect(isModeId('jailbreak')).toBe(false);
  expect(resolveMode('nope').id).toBe(DEFAULT_MODE_ID);
  expect(publicModes().every((m) => m.id && m.label && m.blurb)).toBe(true);
  expect(modeGuidance('builder', 'concise')).toContain('BUILDER');
  expect(modeGuidance('builder', 'concise')).toContain('2-4 sentences');
  expect(modeGuidance(undefined, 'nonsense')).toContain('COMPANION');
});

test('preferences only accept known values', () => {
  expect(sanitizePreferences({ mode_id: 'strategist', response_length: 'detailed' }))
    .toEqual({ mode_id: 'strategist', response_length: 'detailed' });
  expect(sanitizePreferences({ mode_id: 'hacked', response_length: 'x', extra: 1 })).toEqual({});
  expect(sanitizePreferences({ suggestions_enabled: 'yes' })).toEqual({});
  expect(sanitizePreferences(null)).toEqual({});
  expect(publicPreferences({})).toMatchObject({ mode_id: 'companion', suggestions_enabled: true });
  expect(preferencesPrompt({ mode_id: 'coach', response_length: 'concise' })).toContain('COACH');
});

test('one preference record per owner, created on first use', async () => {
  const rows = [];
  const db = { entities: { ChatPreference: {
    filter: async (q) => rows.filter((r) => r.owner_email === q.owner_email),
    create: async (d) => { const r = { ...d, id: 'p1' }; rows.push(r); return r; },
    update: async (id, d) => ({ ...rows.find((r) => r.id === id), ...d }),
  } } };
  const first = await ensurePreferences(db, USER);
  const second = await ensurePreferences(db, USER);
  expect(rows).toHaveLength(1);
  expect(first.id).toBe(second.id);
  expect(first.owner_email).toBe(USER.email);
});

test('attachment metadata: kinds, limits and unsafe urls', () => {
  const list = normalizeAttachments([
    { url: 'https://files.invalid/a/photo.png', name: 'photo.png', mime: 'image/png', size: 2048 },
    { url: 'https://files.invalid/a/brief.pdf', name: 'brief.pdf' },
    { url: 'https://files.invalid/a/clip.mp4', name: 'clip.mp4' },
    { url: 'javascript:alert(1)', name: 'bad' },
    { url: 'https://files.invalid/a/notes', name: 'notes' },
  ], []);
  expect(list.map((a) => a.kind)).toEqual(['image', 'document', 'video', 'other']);
  expect(list[0].size_bytes).toBe(2048);
  expect(list[3].name).toBe('notes');

  const fallback = normalizeAttachments([], ['https://files.invalid/x/scan.jpg']);
  expect(fallback[0]).toMatchObject({ kind: 'image', name: 'scan.jpg' });

  const capped = normalizeAttachments(
    Array.from({ length: MAX_ATTACHMENTS + 5 }, (_, i) => ({ url: `https://files.invalid/f/${i}.txt`, name: `${i}.txt` })),
    [],
  );
  expect(capped).toHaveLength(MAX_ATTACHMENTS);
});

test('calls are owner-scoped and never reported as connected without a provider', async () => {
  const rows = [];
  let n = 0;
  const db = { entities: { VoiceCall: {
    filter: async (q) => rows.filter((r) => r.owner_email === q.owner_email && (!q.id || r.id === q.id)),
    create: async (d) => { const r = { ...d, id: `call${++n}` }; rows.push(r); return r; },
    update: async (id, d) => { const r = rows.find((x) => x.id === id); Object.assign(r, d); return { ...r }; },
    delete: async (id) => { const i = rows.findIndex((x) => x.id === id); rows.splice(i, 1); },
  } } };

  const started = await startOutgoingCall({ db, user: USER, conversationId: 'conv1' });
  expect(started.ok).toBe(false);
  expect(started.code).toBe('telephony_not_configured');
  expect(started.call.status).toBe('failed');
  expect(started.call.error_code).toBe('telephony_not_configured');
  expect(started.call.provider).toBe('none');
  expect(PROVIDER_STATE.configured).toBe(false);

  expect(await listCalls(db, USER)).toHaveLength(1);
  expect(await listCalls(db, OTHER)).toHaveLength(0);
  expect(await deleteCall({ db, user: OTHER, callId: started.call.id })).toBeNull();
  expect(await deleteCall({ db, user: USER, callId: started.call.id })).toBe(started.call.id);
  expect(rows).toHaveLength(0);
  expect(callView(null)).toMatchObject({ direction: 'outgoing', status: 'failed' });
});