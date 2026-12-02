// Client helpers for the chat's Email workspace. Mirrors the server marker and
// derives display state from the stored run — never invents a send result.
export const EMAIL_MARKER = '__EMAIL__';

export function parseEmailMarker(content) {
  if (typeof content !== 'string' || !content.startsWith(EMAIL_MARKER)) return null;
  const nl = content.indexOf('\n');
  const id = content.slice(EMAIL_MARKER.length, nl === -1 ? undefined : nl).trim();
  return /^[a-zA-Z0-9_-]{6,64}$/.test(id) ? { runId: id, text: nl === -1 ? '' : content.slice(nl + 1) } : null;
}

export function emailFields(run) {
  const f = run?.action_draft?.fields || {};
  return {
    to: f.to || '',
    cc: f.cc || '',
    subject: f.subject || '',
    body: typeof f.body === 'string' ? f.body : (run?.action_draft?.copy || ''),
  };
}

export const STATUS_TONE = {
  draft: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  sent: 'border-primary/30 bg-primary/10 text-primary',
  pending: 'border-border bg-muted text-muted-foreground',
  blocked: 'border-destructive/40 bg-destructive/10 text-destructive',
  muted: 'border-border bg-muted text-muted-foreground',
};

export function emailStatus(run) {
  const r = run || {};
  if (r.receipt?.verified) return { key: 'sent', label: 'Sent', tone: 'sent' };
  if (r.status === 'completed') return { key: 'sent', label: 'Sent', tone: 'sent' };
  if (r.status === 'running') return { key: 'sending', label: 'Sending', tone: 'pending' };
  if (r.status === 'blocked') return { key: 'blocked', label: 'Needs Review', tone: 'blocked' };
  if (r.status === 'failed') return { key: 'failed', label: 'Failed', tone: 'blocked' };
  if (r.status === 'cancelled') return { key: 'cancelled', label: 'Cancelled', tone: 'muted' };
  return { key: 'draft', label: 'Draft', tone: 'draft' };
}

export function isSent(run) {
  return emailStatus(run).key === 'sent';
}

// 'open' | 'expired' | 'used' | 'missing' — mirrors the server approval gate.
export function approvalState(run, now = Date.now()) {
  const a = run?.approval || {};
  if (a.used_at || a.claim) return 'used';
  if (!a.expires_at) return 'missing';
  return new Date(a.expires_at).getTime() > now ? 'open' : 'expired';
}

export function canSend(run, now = Date.now()) {
  return run?.status === 'awaiting_approval' && approvalState(run, now) === 'open';
}

export function asList(res) {
  if (Array.isArray(res)) return res;
  return res?.items || [];
}