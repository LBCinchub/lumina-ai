// Call settings: the owner's consent to the AI disclosure spoken on every
// call, plus an optional callback number. Owner-scoped and server-written;
// no provider credentials ever live here.

export const DEFAULT_CALL_PREFERENCES = {
  consent_to_ai_disclosure: false,
  callback_number: '',
};

// Accepts a loosely formatted international number and returns it in a single
// canonical form, or null when it is not usable.
export function normalizePhoneNumber(value: any) {
  if (typeof value !== 'string') return null;
  const compact = value.replace(/[\s().-]/g, '');
  if (!/^\+?[1-9]\d{6,14}$/.test(compact)) return null;
  return compact.startsWith('+') ? compact : `+${compact}`;
}

export function callPreferenceView(record: any) {
  return {
    consent_to_ai_disclosure: record?.consent_to_ai_disclosure === true,
    callback_number: typeof record?.callback_number === 'string' ? record.callback_number : '',
    changed_at: record?.changed_at || null,
  };
}

export async function loadCallPreferences(db: any, user: any) {
  const rows = await db.entities.CallPreference.filter({ owner_email: user.email }, '-updated_date', 1);
  const record = (Array.isArray(rows) ? rows : []).find((r) => r?.owner_email === user.email) || null;
  return { record, ...callPreferenceView(record) };
}

export async function updateCallPreferences(db: any, user: any, patch: any, existing: any = null) {
  const current = existing || (await loadCallPreferences(db, user));
  const next: any = {
    owner_email: user.email,
    consent_to_ai_disclosure: typeof patch?.consent_to_ai_disclosure === 'boolean'
      ? patch.consent_to_ai_disclosure
      : current.consent_to_ai_disclosure === true,
    callback_number: current.callback_number || '',
    changed_at: new Date().toISOString(),
  };
  if (patch && Object.prototype.hasOwnProperty.call(patch, 'callback_number')) {
    const raw = String(patch.callback_number || '').trim();
    if (raw === '') next.callback_number = '';
    else {
      const normalized = normalizePhoneNumber(raw);
      if (!normalized) return { error: 'That number does not look right. Use the international format, for example +14155550123.' };
      next.callback_number = normalized;
    }
  }

  const record = current.record
    ? await db.entities.CallPreference.update(current.record.id, next)
    : await db.entities.CallPreference.create(next);
  return { settings: callPreferenceView(record) };
}