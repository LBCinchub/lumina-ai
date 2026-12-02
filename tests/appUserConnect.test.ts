// The shared provider consent handoff (same flow Autopilot uses for Gmail):
// the consent window opens, this page stays put, and the connection is only
// reported once the server has re-probed the provider.
import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  startConnect, waitForConnectWindow, connectErrorMessage, notConnectedMessage,
  isProviderUrl, POPUP_BLOCKED_MESSAGE,
} from '../src/lib/appUserConnect.js';

test('only HTTPS provider URLs are opened', () => {
  assert.equal(isProviderUrl('https://accounts.google.com/o/oauth2/auth'), true);
  assert.equal(isProviderUrl('http://accounts.google.com'), false);
  assert.equal(isProviderUrl('javascript:alert(1)'), false);
  assert.equal(isProviderUrl(undefined), false);
});

test('the connector id and the provider URL it returns are both used', async () => {
  let asked = null;
  const popup = await startConnect({
    connectorId: 'conn-gmail',
    connectAppUser: async (id) => { asked = id; return 'https://accounts.google.com/o/oauth2/auth?x=1'; },
    openWindow: (href) => ({ href, closed: false }),
  });
  assert.equal(asked, 'conn-gmail');
  assert.match(popup.href, /^https:\/\/accounts\.google\.com/);
});

test('a blocked pop-up is reported plainly and nothing is connected', async () => {
  await assert.rejects(
    startConnect({
      connectorId: 'conn-gmail',
      connectAppUser: async () => 'https://accounts.google.com/x',
      openWindow: () => null,
    }),
    /popup_blocked/
  );
  assert.match(connectErrorMessage(new Error('popup_blocked'), 'Gmail'), /Blocked The Pop-Up/);
  assert.equal(connectErrorMessage(new Error('popup_blocked'), 'Gmail'), POPUP_BLOCKED_MESSAGE);
});

test('a non-URL answer or a missing connector never opens a window', async () => {
  await assert.rejects(
    startConnect({ connectorId: 'conn-gmail', connectAppUser: async () => ({ url: 'x' }), openWindow: () => ({}) }),
    /no_url/
  );
  await assert.rejects(
    startConnect({ connectorId: '', connectAppUser: async () => 'https://x.test', openWindow: () => ({}) }),
    /unavailable/
  );
});

test('a provider refusal keeps its specific explanation', () => {
  const err = { response: { status: 403 } };
  assert.match(connectErrorMessage(err, 'Gmail'), /HTTP 403/);
  assert.match(notConnectedMessage('Gmail'), /Gmail is still not connected/);
});

test('the handoff resolves once the consent window closes', async () => {
  const popup = { closed: false };
  const done = waitForConnectWindow(popup, { intervalMs: 5, maxMs: 1000 });
  setTimeout(() => { popup.closed = true; }, 20);
  await done;
  assert.equal(popup.closed, true);
});

test('the handoff stops waiting at its cap', async () => {
  const started = Date.now();
  await waitForConnectWindow({ closed: false }, { intervalMs: 5, maxMs: 20 });
  assert.ok(Date.now() - started < 1000);
});