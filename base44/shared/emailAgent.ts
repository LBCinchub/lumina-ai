import { invokeLbcAi } from './lbcAi.ts';
// In-chat email drafting for the LBC AI Email workspace.
//
// A chat request becomes an owner-scoped DRAFT, never a send. The owner reviews
// the exact recipient, subject and body in the chat's email workspace and
// confirms there; the send itself runs through the existing autopilot
// `approve` action, which re-checks the hash-bound, expiring, single-use
// approval and dispatches with the owner's own Gmail connection. Nothing in
// this module can send anything.
import { EMAIL_RE } from './gmailMime.ts';
import { DESTINATIONS, GMAIL_CONNECTOR_ID, APPROVAL_TTL_MS, draftHash, validateFields } from './autopilotActions.ts';
import { auditEntry } from './autopilotEngine.ts';
import { getUserPlan } from './tiers.ts';

export const EMAIL_MARKER = '__EMAIL__';
export const CONNECT_MARKER = '__CONNECT__';
const DEDUPE_WINDOW_MS = 10 * 60 * 1000;
const ADDRESS_RE = /[^\s<>()",;:]+@[^\s<>()",;:]+\.[A-Za-z]{2,}/g;

// The first syntactically valid address the owner typed. Never invented.
export function recipientFrom(message: unknown): string {
  const found = String(message || '').match(ADDRESS_RE) || [];
  const hit = found.find((a) => EMAIL_RE.test(a));
  return hit ? hit.slice(0, 320) : '';
}

export function draftPrompt(message: unknown, history: any[]): string {
  const thread = (history || [])
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'Owner' : 'LBC AI'}: ${String(m.content || '').slice(0, 1200)}`)
    .join('\n');
  return `You write ONE email for the owner of LBC AI, ready for their review before sending.

Owner's request:
"""${String(message || '').slice(0, 4000)}"""

Recent conversation, context only:
${thread || '(none)'}

Rules:
- Keep the recipient exactly as the owner gave it. Never add, guess or change recipients.
- Write a short, specific subject and a plain-text body in the owner's voice.
- Use only facts from the request and the conversation. If something needed is missing, leave a clear [placeholder] instead of inventing it.
- No markdown, no invented signatures, no attachments.
Return JSON: {"to","cc","subject","body"}.`;
}

const str = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

// Clamp whatever the model returned to the exact fields the approval covers.
export function normalizeDraft(out: any, fallbackTo: string) {
  const o = out && typeof out === 'object' ? out : {};
  return {
    to: str(o.to, 320) || fallbackTo,
    cc: str(o.cc, 1000),
    subject: str(o.subject, 255),
    body: typeof o.body === 'string' ? o.body.trim().slice(0, 20000) : '',
  };
}

export function emailReply(runId: string, fields: any): string {
  const to = String(fields?.to || '').split(',')[0].trim();
  const subject = String(fields?.subject || '').slice(0, 120);
  return `${EMAIL_MARKER}${runId}\nI drafted it in your email workspace: "${subject}" to ${to}. Review the recipient, subject and wording there. Nothing is sent until you press Send and confirm.`;
}

export function parseEmailMarker(content: unknown) {
  if (typeof content !== 'string' || !content.startsWith(EMAIL_MARKER)) return null;
  const nl = content.indexOf('\n');
  const id = content.slice(EMAIL_MARKER.length, nl === -1 ? undefined : nl).trim();
  return /^[a-zA-Z0-9_-]{6,64}$/.test(id) ? { runId: id, text: nl === -1 ? '' : content.slice(nl + 1) } : null;
}

// One owner-scoped draft row in the same pipeline the approval action reads.
export async function createEmailDraft({ db, user, conversationId, fields }: any) {
  const draft = {
    kind: 'email_send',
    destination_id: 'gmail',
    destination_label: DESTINATIONS.gmail.label,
    fields,
    copy: fields.body,
    attachments: [],
  };
  const hash = await draftHash(draft);
  return db.entities.AutopilotRun.create({
    owner_user_id: user.id,
    kind: 'email',
    goal: `Email: ${fields.subject}`.slice(0, 300),
    document_ids: [],
    steps: [],
    status: 'awaiting_approval',
    action_draft: draft,
    context: conversationId ? { conversation_id: conversationId } : {},
    approval: { content_hash: hash, expires_at: new Date(Date.now() + APPROVAL_TTL_MS).toISOString(), used_at: null, claim: null },
    blocked_reason: null,
    plan_summary: null,
    clarifying_question: null,
    audit: [auditEntry('created', 'Drafted from chat'), auditEntry('drafted', 'Preview ready for Gmail')],
  });
}

// A double send or a second tab must not create a second identical draft.
async function reusableDraft(db: any, user: any, conversationId: string, subject: string) {
  const rows = await db.entities.AutopilotRun
    .filter({ owner_user_id: user.id, kind: 'email', status: 'awaiting_approval' }, '-created_date', 5)
    .catch(() => []);
  return (rows || []).find((r: any) =>
    r.context?.conversation_id === conversationId &&
    r.action_draft?.fields?.subject === subject &&
    Date.now() - new Date(r.created_date).getTime() < DEDUPE_WINDOW_MS) || null;
}

export async function handleChatEmail({ base44, db, user, conversationId, message, history }: any) {
  const plan = await getUserPlan(base44, user);
  if (plan !== 'ultra') {
    return {
      content: 'Drafting and sending email is part of LBC AI Ultra, because it works through your own connected Gmail account. I can still write the message with you here in chat on this plan; nothing is sent either way.',
    };
  }

  let connected = false;
  try {
    const c = await base44.asServiceRole.connectors.getCurrentAppUserConnection(GMAIL_CONNECTOR_ID);
    connected = !!c?.accessToken;
  } catch (_) {
    connected = false;
  }
  if (!connected) {
    return {
      content: `I can draft this in the email workspace, but I need your own Gmail connected first, since that is the account the message would leave from. Nothing is sent without your confirmation.\n\nConnect it below, then ask me again.${CONNECT_MARKER}gmail__`,
    };
  }

  const to = recipientFrom(message);
  if (!to) {
    return { content: 'Who should it go to? Give me the email address and I will draft the subject and message in the email workspace. You will review and confirm before anything is sent.' };
  }

  let drafted: any = null;
  try {
    drafted = await invokeLbcAi(base44, {
      model: 'claude_opus_5_5',
      prompt: draftPrompt(message, history),
      response_json_schema: {
        type: 'object',
        properties: { to: { type: 'string' }, cc: { type: 'string' }, subject: { type: 'string' }, body: { type: 'string' } },
        required: ['subject', 'body'],
      },
    });
  } catch (_) {
    drafted = null;
  }

  const fields = normalizeDraft(drafted, to);
  const { errors, missing } = validateFields('email_send', fields, []);
  if (errors.length) return { content: `I could not turn that into a sendable draft: ${errors[0]} Nothing was saved.` };
  if (missing.length) {
    return { content: 'I could not write a complete draft from that yet. Tell me what the email should say, or give me the key points, and I will draft it here. Nothing was sent.' };
  }

  const existing = await reusableDraft(db, user, conversationId, fields.subject);
  const run = existing || await createEmailDraft({ db, user, conversationId, fields });
  return { content: emailReply(run.id, fields), run_id: run.id, reused: !!existing };
}