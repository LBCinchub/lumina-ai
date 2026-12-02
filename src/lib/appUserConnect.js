// One implementation of the provider consent handoff for per-user (APP_USER)
// connectors. This is the flow Autopilot already uses for Gmail: the
// provider's own sign-in page opens in a separate window, this page stays
// where it is, and the connection is re-checked once that window closes.
// Nothing here holds a token, and nothing is reported connected until the
// server re-probes the provider. No SDK import, so the wording is testable.

export const POPUP_BLOCKED_MESSAGE =
  'Your Browser Blocked The Pop-Up — Allow Pop-Ups For This Site And Try Again.';

// Only a real HTTPS provider URL is ever opened.
export function isProviderUrl(url) {
  return typeof url === 'string' && /^https:\/\//i.test(url);
}

// Opens the provider's consent page and resolves to that window. A throw means
// no authorization was started, so nothing was connected.
export async function startConnect({ connectorId, connectAppUser, openWindow }) {
  if (!connectorId || typeof connectAppUser !== 'function') throw new Error('unavailable');
  // connectAppUser resolves to the provider URL string (SDK >= 0.8.53).
  const url = await connectAppUser(connectorId);
  if (!isProviderUrl(url)) throw new Error('no_url');
  const open = openWindow || ((href) => window.open(href, '_blank'));
  const popup = open(url);
  if (!popup) throw new Error('popup_blocked');
  return popup;
}

// Resolves once the consent window closes, or after the wait cap, so the
// caller can re-check the connection. Never polls forever.
export function waitForConnectWindow(popup, { maxMs = 240000, intervalMs = 500 } = {}) {
  if (!popup) return Promise.resolve();
  return new Promise((resolve) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (popup.closed || Date.now() - started >= maxMs) {
        clearInterval(timer);
        resolve();
      }
    }, intervalMs);
  });
}

// Specific, honest wording for a handoff that did not connect anything.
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

export function connectErrorMessage(err, name = 'this service') {
  if (String(err?.message || '') === 'popup_blocked') return POPUP_BLOCKED_MESSAGE;
  return describeConnectError(err, name);
}

// Shown when the window closed but the provider did not confirm the grant.
export function notConnectedMessage(name) {
  return `${name} is still not connected, so nothing changed. Finish the sign-in in the window that opened, then connect again. If the provider showed an error, an owner may need to approve this app's access.`;
}