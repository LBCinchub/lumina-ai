// In-chat email drafting: the chat request becomes an owner-scoped DRAFT only.
// Nothing here can send; the workspace approval action does that.
import { test, expect } from 'vitest';
import {
  EMAIL_MARKER, recipientFrom, normalizeDraft, emailReply, parseEmailMarker as serverParse, handleChatEmail,
} from '../base44/shared/emailAgent.ts';
import {
  parseEmailMarker as clientParse, emailFields, emailStatus, canSend, approvalState,
} from '../src/lib/emailWorkspace.js';

const ULTRA = { entities: { UserSubscription: { filter: async () => [{ plan: 'ultra', subscription_status: 'active', created_date: '2026-01-01' }] } } };

function harness({ connected = true, llm = { to: 'sam@x.com', cc: '', subject: 'Launch plan', body: 'Hi Sam, here is the plan.' } } = {}) {
  const created: any[] = [];
  const db = {
    entities: {
      AutopilotRun: {
        filter: async () => [],
        create: async (row: any) => { const rec = { ...row, id: 'run-1', created_date: new Date().toISOString() }; created.push(rec); return rec; },
      },
    },
  };
  const base44 = {
    ...ULTRA,
    integrations: { Core: { InvokeLLM: async () => llm } },
    asServiceRole: { connectors: { getCurrentAppUserConnection: async () => (connected ? { accessToken: 'tok' } : null) } },
  };
  return { created, args: { base44, db, user: { id: 'u1', email: 'a@example.invalid' }, conversationId: 'c1', message: 'Draft an email to sam@x.com about the launch', history: [] } };
}

test('takes the recipient the owner typed, never invents one', () => {
  expect(recipientFrom('send this to sam@x.com please')).toBe('sam@x.com');
  expect(recipientFrom('draft an email about the launch')).toBe('');
  expect(recipientFrom('not an address: sam@')).toBe('');
});

test('normalizeDraft clamps fields and keeps the typed recipient as the fallback', () => {
  const f = normalizeDraft({ to: '', cc: 'a@b.co', subject: 'x'.repeat(400), body: 'hi' }, 'sam@x.com');
  expect(f.to).toBe('sam@x.com');
  expect(f.subject.length).toBe(255);
  expect(f.body).toBe('hi');
  expect(normalizeDraft(null, 'sam@x.com')).toEqual({ to: 'sam@x.com', cc: '', subject: '', body: '' });
});

test('server and client parse the same marker', () => {
  const content = emailReply('run-abc123', { to: 'sam@x.com', subject: 'Launch' });
  expect(content.startsWith(`${EMAIL_MARKER}run-abc123\n`)).toBe(true);
  expect(serverParse(content)).toEqual(clientParse(content));
  expect(clientParse(content)?.runId).toBe('run-abc123');
  expect(clientParse('plain text')).toBeNull();
});

test('a chat email request creates a reviewable draft and never sends', async () => {
  const h = harness();
  const out: any = await handleChatEmail(h.args);
  expect(out.content.startsWith(`${EMAIL_MARKER}run-1\n`)).toBe(true);
  expect(h.created).toHaveLength(1);
  const run = h.created[0];
  expect(run.kind).toBe('email');
  expect(run.status).toBe('awaiting_approval');
  expect(run.action_draft.kind).toBe('email_send');
  expect(run.action_draft.destination_id).toBe('gmail');
  expect(run.action_draft.fields).toMatchObject({ to: 'sam@x.com', subject: 'Launch plan' });
  expect(run.approval.content_hash).toMatch(/^[a-f0-9]{64}$/);
  expect(run.receipt).toBeUndefined();
  expect(run.context).toEqual({ conversation_id: 'c1' });
});

test('no Gmail connection: hands off to the connect card and creates nothing', async () => {
  const h = harness({ connected: false });
  const out: any = await handleChatEmail(h.args);
  expect(h.created).toHaveLength(0);
  expect(out.content).toContain('__CONNECT__gmail__');
});

test('no recipient in the request: asks for one instead of guessing', async () => {
  const h = harness();
  const out: any = await handleChatEmail({ ...h.args, message: 'draft an email about the launch' });
  expect(h.created).toHaveLength(0);
  expect(out.content).toMatch(/who should it go to/i);
});

test('draft and sent are clearly different states', () => {
  expect(emailStatus({ status: 'awaiting_approval' }).key).toBe('draft');
  expect(emailStatus({ status: 'awaiting_approval' }).label).toBe('Draft');
  expect(emailStatus({ status: 'completed', receipt: { verified: true } }).key).toBe('sent');
  expect(emailStatus({ status: 'running' }).key).toBe('sending');
});

test('an expired or used approval can never send', () => {
  const now = Date.now();
  const open = { status: 'awaiting_approval', approval: { expires_at: new Date(now + 60000).toISOString() } };
  const expired = { status: 'awaiting_approval', approval: { expires_at: new Date(now - 1000).toISOString() } };
  const used = { status: 'awaiting_approval', approval: { expires_at: new Date(now + 60000).toISOString(), used_at: new Date().toISOString() } };
  expect(canSend(open, now)).toBe(true);
  expect(canSend(expired, now)).toBe(false);
  expect(canSend(used, now)).toBe(false);
  expect(approvalState(expired, now)).toBe('expired');
  expect(approvalState(used, now)).toBe('used');
});

test('fields come from the approved draft, never from a guess', () => {
  const run = { action_draft: { fields: { to: 'a@b.co', subject: 'Hi', body: 'Body' }, copy: 'Body' } };
  expect(emailFields(run)).toEqual({ to: 'a@b.co', cc: '', subject: 'Hi', body: 'Body' });
  expect(emailFields({ action_draft: { copy: 'Only copy' } }).body).toBe('Only copy');
});