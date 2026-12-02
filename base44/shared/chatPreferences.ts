// Per-owner chat preferences: assistant mode and reply length. One record per
// owner, created server-side on first read, never trusted from the browser.

import {
  DEFAULT_MODE_ID, isModeId, isResponseLength, modeGuidance,
} from './assistantModes.ts';

export const DEFAULT_PREFERENCES = {
  mode_id: 'companion',
  response_length: 'balanced',
  suggestions_enabled: true,
  voice_replies_enabled: false,
};

// Only these fields can be changed from the app, and only to valid values.
export function sanitizePreferences(input: any) {
  const out: any = {};
  if (!input || typeof input !== 'object') return out;
  if (isModeId(input.mode_id)) out.mode_id = input.mode_id;
  if (isResponseLength(input.response_length)) out.response_length = input.response_length;
  if (typeof input.suggestions_enabled === 'boolean') out.suggestions_enabled = input.suggestions_enabled;
  if (typeof input.voice_replies_enabled === 'boolean') out.voice_replies_enabled = input.voice_replies_enabled;
  return out;
}

function defaultsFor(email: string) {
  return {
    owner_email: email,
    ...DEFAULT_PREFERENCES,
    mode_id: DEFAULT_MODE_ID,
    changed_at: new Date().toISOString(),
  };
}

// Reads the owner's preferences; null when they have none yet.
export async function loadPreferences(db: any, user: any) {
  const rows = await db.entities.ChatPreference.filter({ owner_email: user.email }, '-created_date', 1);
  return rows[0] || null;
}

// Reads the owner's preferences, creating the default record on first use.
export async function ensurePreferences(db: any, user: any) {
  const existing = await loadPreferences(db, user);
  if (existing) return existing;
  return db.entities.ChatPreference.create(defaultsFor(user.email));
}

export function preferencesPrompt(prefs: any) {
  return modeGuidance(prefs?.mode_id, prefs?.response_length);
}

export function publicPreferences(prefs: any) {
  return {
    mode_id: prefs?.mode_id || DEFAULT_PREFERENCES.mode_id,
    response_length: prefs?.response_length || DEFAULT_PREFERENCES.response_length,
    suggestions_enabled: prefs?.suggestions_enabled !== false,
    voice_replies_enabled: prefs?.voice_replies_enabled === true,
    changed_at: prefs?.changed_at || null,
  };
}