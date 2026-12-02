// Voice call scaffold. This app has no telephony provider connected, so calls
// are never presented as connected: an attempt is recorded honestly as failed
// with a clear reason, and call history is the owner's own records only.

export const TELEPHONY_PROVIDER = 'none';

export const PROVIDER_STATE = {
  configured: false,
  provider: TELEPHONY_PROVIDER,
  label: 'No telephone provider connected',
  detail: 'In-app voice chat works now. Real phone calls need a telephony provider, a verified number and an approved call flow before they can connect.',
};

export const CALL_DIRECTIONS = ['incoming', 'outgoing'];
export const ACTIVE_STATUSES = ['dialing', 'ringing', 'connecting', 'active'];
export const MAX_CALLS = 50;

export function isDirection(value: any) {
  return CALL_DIRECTIONS.includes(value);
}

export function callView(record: any) {
  return {
    id: record?.id,
    direction: record?.direction || 'outgoing',
    status: record?.status || 'failed',
    provider: record?.provider || TELEPHONY_PROVIDER,
    conversation_id: record?.conversation_id || '',
    started_at: record?.started_at || null,
    started_at: record?.started_at || record?.created_date || null,
    ended_at: record?.ended_at || null,
    duration_seconds: record?.duration_seconds || 0,
    error_code: record?.error_code || null,
    error_message: record?.error_message || null,
  };
}

export async function listCalls(db: any, user: any, limit = MAX_CALLS) {
  const rows = await db.entities.VoiceCall.filter({ owner_email: user.email }, '-created_date', Math.min(limit, MAX_CALLS));
  return rows.map(callView);
}

// Starts an outgoing call attempt. With no provider configured the attempt is
// stored as a failed call with the real reason, never as a live call.
export async function startOutgoingCall({ db, user, conversationId }: any) {
  const now = new Date().toISOString();
  const record = await db.entities.VoiceCall.create({
    owner_email: user.email,
    direction: 'outgoing',
    status: 'failed',
    provider: TELEPHONY_PROVIDER,
    conversation_id: typeof conversationId === 'string' ? conversationId.slice(0, 64) : '',
    started_at: now,
    ended_at: now,
    duration_seconds: 0,
    error_code: 'telephony_not_configured',
    error_message: 'No telephone provider is connected, so this call did not go out.',
  });
  return {
    ok: false,
    code: 'telephony_not_configured',
    message: PROVIDER_STATE.detail,
    call: callView(record),
  };
}

// Ends an in-flight call the owner owns. Nothing to re-run if it is already over.
export async function endCall({ db, user, callId }: any) {
  const rows = await db.entities.VoiceCall.filter({ id: callId, owner_email: user.email }, 1);
  const record = rows[0];
  if (!record) return null;
  if (!ACTIVE_STATUSES.includes(record.status)) return callView(record);
  const endedAt = new Date();
  const startedAt = Date.parse(record.started_at || '');
  const duration = Number.isFinite(startedAt) ? Math.max(0, Math.round((Date.now() - startedAt) / 1000)) : 0;
  const updated = await db.entities.VoiceCall.update(record.id, {
    status: 'ended',
    ended_at: endedAt.toISOString(),
    duration_seconds: duration,
  });
  return callView(updated);
}

export async function deleteCall({ db, user, callId }: any) {
  if (typeof callId !== 'string' || !callId) return null;
  const rows = await db.entities.VoiceCall.filter({ id: callId, owner_email: user.email });
  const record = rows[0];
  if (!record) return null;
  await db.entities.VoiceCall.delete(record.id);
  return record.id;
}