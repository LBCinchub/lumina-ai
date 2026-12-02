import { base44 } from '@/api/base44Client';

// The OAuth handoff leaves the app, so the conversation to come back to is
// remembered for a short while. Only the service id and conversation id are
// kept — never a token.
export const CONNECT_RETURN_KEY = 'lbc:connect-return';
const MAX_AGE_MS = 30 * 60 * 1000;

export function takeConnectReturn() {
  try {
    const raw = sessionStorage.getItem(CONNECT_RETURN_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(CONNECT_RETURN_KEY);
    const parsed = JSON.parse(raw);
    if (!parsed?.service) return null;
    if (Date.now() - (parsed.at || 0) > MAX_AGE_MS) return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

export function clearConnectReturn() {
  try {
    sessionStorage.removeItem(CONNECT_RETURN_KEY);
  } catch (_) {}
}

// Starts the provider's own consent flow. Resolves to a URL the caller sends
// the browser to; a failure means nothing was connected.
export async function beginConnect(service, conversationId) {
  if (!service?.connector_id) throw new Error('unavailable');
  try {
    sessionStorage.setItem(
      CONNECT_RETURN_KEY,
      JSON.stringify({ service: service.id, conversation_id: conversationId || null, at: Date.now() })
    );
  } catch (_) {}
  try {
    const url = await base44.connectors.connectAppUser(service.connector_id);
    if (!url) throw new Error('no_url');
    window.location.href = url;
  } catch (err) {
    clearConnectReturn();
    throw err;
  }
}

// Turns a failed connectAppUser call into a specific, honest message. Nothing
// was connected in any of these cases.
export function describeConnectError(err, name = 'this service') {
  const status = err?.response?.status || err?.status || null;
  const detail = String(err?.response?.data?.error || err?.response?.data?.message || err?.message || '');
  if (detail === 'unavailable') return `${name} cannot be connected from this workspace yet, so nothing was connected.`;
  if (detail === 'no_url') return `No authorization page came back for ${name}, so nothing was connected.`;
  if (status === 401) return `Your session expired before ${name} could be connected. Sign in again and retry.`;
  if (status === 403) {
    return `The workspace refused to start the ${name} authorization (HTTP 403), so nothing was connected. An owner can check the app's OAuth client and permissions in Dashboard → Integrations.`;
  }
  if (status === 429) return `Too many connection attempts just now. Wait a moment and try ${name} again; nothing was connected.`;
  if (status && status >= 500) return `The connection service failed (HTTP ${status}), so nothing was connected. Try again shortly.`;
  return `The ${name} authorization could not be started${status ? ` (HTTP ${status})` : ''}, so nothing was connected.`;
}

export async function disconnectService(service) {
  if (!service?.connector_id) throw new Error('unavailable');
  await base44.connectors.disconnectAppUser(service.connector_id);
}