import { test, expect, vi, afterEach } from 'vitest';
import { detectConnectorIntent, handleConnectorIntent, connectFailedMessage, CONNECT_MARKER } from '../base44/shared/chatConnectors.ts';
import { serviceStatus, directory } from '../base44/shared/connectorStatus.ts';
import { matchService, SERVICES } from '../base44/shared/connectorCatalog.ts';

const SECRET = 'ya29.secret-token-value';

const fakeBase44 = (token: string | null = SECRET) => ({
  asServiceRole: { connectors: { getCurrentAppUserConnection: async () => ({ accessToken: token }) } },
});

const gmail = SERVICES.find((s) => s.id === 'gmail')!;
const drive = SERVICES.find((s) => s.id === 'googledrive')!;

afterEach(() => {
  vi.unstubAllGlobals();
});

test('chat recognises connect / reconnect / disconnect requests', () => {
  expect(detectConnectorIntent('connect Gmail')).toMatchObject({ kind: 'connect' });
  expect(detectConnectorIntent('connect Gmail')?.service?.id).toBe('gmail');
  expect(detectConnectorIntent('please connect my google calendar')?.service?.id).toBe('googlecalendar');
  expect(detectConnectorIntent('reconnect my gmail')?.kind).toBe('reconnect');
  expect(detectConnectorIntent('disconnect github')?.kind).toBe('disconnect');
  expect(detectConnectorIntent('connect my bank account')?.kind).toBe('unknown');
});

test('ordinary chat is never mistaken for a connection request', () => {
  expect(detectConnectorIntent("what's connected?")).toBeNull();
  expect(detectConnectorIntent('send an email to Sam')).toBeNull();
  expect(detectConnectorIntent('summarise this github repo')).toBeNull();
  expect(detectConnectorIntent('')).toBeNull();
});

test('services resolve on word boundaries', () => {
  expect(matchService('connect gmail')?.id).toBe('gmail');
  expect(matchService('connect google calendar')?.id).toBe('googlecalendar');
  expect(matchService('connect notion')?.id).toBe('notion');
  expect(matchService('connect nothing at all')).toBeNull();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test('a verified connection reports the provider identity and no token', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ emailAddress: 'ada@example.com' }) })));
  const status = await serviceStatus(fakeBase44(), gmail);
  expect(status.state).toBe('connected');
  expect(status.account).toBe('ada@example.com');
  expect(status.connectable).toBe(true);
  expect(JSON.stringify(status)).not.toContain(SECRET);
});

test('a rejected token is reported as needs reconnect', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 401, json: async () => ({}) })));
  const status = await serviceStatus(fakeBase44(), gmail);
  expect(status.state).toBe('needs_reconnect');
  expect(JSON.stringify(status)).not.toContain(SECRET);
});

test('no saved connection is not connected, and a provider outage is not claimed as connected', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })));
  const missing = await serviceStatus(fakeBase44(null), gmail);
  expect(missing.state).toBe('not_connected');
  const outage = await serviceStatus(fakeBase44(), gmail);
  expect(outage.state).toBe('unknown');
});

test('services without a registered OAuth app are honestly unavailable', async () => {
  const drive = SERVICES.find((s) => s.id === 'googledrive')!;
  const status = await serviceStatus(fakeBase44(), drive);
  expect(status.state).toBe('unavailable');
  expect(status.connectable).toBe(false);
  expect(status.detail).toMatch(/owner or workspace admin|OAuth app/i);
});

test('the whole directory is token-free', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })));
  const rows = await directory(fakeBase44());
  expect(rows.length).toBe(SERVICES.length);
  expect(JSON.stringify(rows)).not.toContain(SECRET);
  expect(rows.filter((s) => s.connectable).map((s) => s.id)).toEqual(['gmail', 'googlecalendar', 'github']);
});

test('the connect reply names the access and hands off to a button, without connecting', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })));
  const intent = detectConnectorIntent('connect Gmail')!;
  const { content } = await handleConnectorIntent(intent, { base44: fakeBase44(null) });
  expect(content).toContain('Search and read messages in your mailbox');
  expect(content).toContain(`${CONNECT_MARKER}gmail__`);
  expect(content).toContain('Nothing is connected');
  expect(content).not.toContain(SECRET);
});

test('an unavailable service gives a safe next step and no connect button', async () => {
  const drive = detectConnectorIntent('connect google drive')!;
  const { content } = await handleConnectorIntent(drive, { base44: fakeBase44(null) });
  expect(content).not.toContain(CONNECT_MARKER);
  expect(content).toMatch(/owner|workspace admin/i);
  expect(content).toContain('/services');
});

test('an already connected service is reported without a connect card', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ emailAddress: 'ada@example.com' }) })));
  const { content } = await handleConnectorIntent({ kind: 'connect', service: gmail }, { base44: fakeBase44() });
  expect(content).toContain('already connected');
  expect(content).not.toContain(CONNECT_MARKER);
});

test('a new connection explains the access and offers the handoff', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 401, json: async () => ({}) })));
  const { content } = await handleConnectorIntent({ kind: 'connect', service: gmail }, { base44: fakeBase44(null) });
  expect(content).toContain(`${CONNECT_MARKER}gmail__`);
  expect(content).toContain('Search and read messages in your mailbox');
  expect(content).toContain('Nothing is connected until you press the button');
});

test('an unavailable service explains the owner requirement and offers no connect', async () => {
  const drive = SERVICES.find((s) => s.id === 'googledrive')!;
  const { content } = await handleConnectorIntent({ kind: 'connect', service: drive }, { base44: fakeBase44() });
  expect(content).toContain('workspace admin');
  expect(content).not.toContain(CONNECT_MARKER);
});

test('the directory covers every service and carries no credentials', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ emailAddress: 'a@b.c', login: 'ada', items: [{ id: 'primary' }] }) })));
  const services = await directory(fakeBase44());
  expect(services.length).toBe(SERVICES.length);
  expect(JSON.stringify(services)).not.toContain(SECRET);
  expect(services.filter((s) => s.connectable).map((s) => s.id).sort()).toEqual(['github', 'gmail', 'googlecalendar']);
});

test('the chat reply offers the handoff and never a credential', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })));
  const reply = await handleConnectorIntent({ kind: 'connect', service: gmail }, { base44: fakeBase44(null) });
  expect(reply.content).toContain(`${CONNECT_MARKER}gmail__`);
  expect(reply.content).toContain('Search and read messages');
  expect(JSON.stringify(reply)).not.toContain(SECRET);
});

test('an unavailable service explains that an owner connection is required', async () => {
  const drive = SERVICES.find((s) => s.id === 'googledrive')!;
  const reply = await handleConnectorIntent({ kind: 'connect', service: drive }, { base44: fakeBase44() });
  expect(reply.content).not.toContain(CONNECT_MARKER);
  expect(reply.content).toContain('workspace');
  expect(reply.content).toContain('Nothing was connected');
});

test('a connected service is reported as already connected without a connect card', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ emailAddress: 'ada@example.com' }) })));
  const reply = await handleConnectorIntent({ kind: 'connect', service: gmail }, { base44: fakeBase44() });
  expect(reply.content).toContain('already connected');
  expect(reply.content).not.toContain(CONNECT_MARKER);
});

test('the directory carries permission wording and never a token', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 401, json: async () => ({}) })));
  const services = await directory(fakeBase44());
  expect(services.length).toBe(SERVICES.length);
  expect(services.every((s) => Array.isArray(s.permissions) && s.permissions.length > 0)).toBe(true);
  expect(JSON.stringify(services)).not.toContain(SECRET);
  expect(services.find((s) => s.id === 'gmail')?.state).toBe('needs_reconnect');
});

test('a denied Google authorization is reported honestly with the real causes', () => {
  const message = connectFailedMessage(gmail, 'not_connected');
  expect(message).toContain('was not connected');
  expect(message).not.toMatch(/is connected as|connected successfully|you're all set/i);
  expect(message).toContain('Google refused the authorization');
  expect(message).toContain('test-user list');
  expect(message).toContain(`${CONNECT_MARKER}gmail__`);
});

test('a rejected saved connection asks for a reconnect', () => {
  const message = connectFailedMessage(gmail, 'needs_reconnect');
  expect(message).toContain('still needs to be reconnected');
  expect(message).toContain(`${CONNECT_MARKER}gmail__`);
});

test('a non-Google failure stays short and never blames Google', () => {
  const github = SERVICES.find((s) => s.id === 'github')!;
  const message = connectFailedMessage(github, 'not_connected');
  expect(message).toContain('was not connected');
  expect(message).not.toContain('Google');
  expect(message).toContain(`${CONNECT_MARKER}github__`);
});
test('social services are in the directory and resolve by name', () => {
  for (const [text, id] of [
    ['connect facebook', 'facebook_pages'],
    ['connect instagram', 'instagram'],
    ['connect linkedin', 'linkedin'],
    ['connect tiktok', 'tiktok'],
    ['connect discord', 'discord'],
  ] as const) {
    expect(matchService(text)?.id).toBe(id);
    const service = SERVICES.find((s) => s.id === id)!;
    expect(service.category).toBe('Social');
    expect(service.integration_type).toBe(id);
  }
});

test('social services stay honestly unavailable until an OAuth app is registered', async () => {
  for (const id of ['facebook_pages', 'instagram', 'linkedin', 'tiktok', 'discord']) {
    const service = SERVICES.find((s) => s.id === id)!;
    if (service.mode === 'app_user') continue; // registered in this workspace
    const status = await serviceStatus(fakeBase44(), service);
    expect(status.state).toBe('unavailable');
    expect(status.connectable).toBe(false);
    expect(status.detail).toMatch(/OAuth app|workspace admin/i);
    expect(JSON.stringify(status)).not.toContain(SECRET);
  }
});
