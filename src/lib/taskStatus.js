// Clear task status + soft-archive rules. Pure, unit-tested.
export const DAY_MS = 24 * 60 * 60 * 1000;
const t = (v) => { const n = v ? new Date(v).getTime() : NaN; return Number.isFinite(n) ? n : null; };
export function finishedAt(run) {
  return t(run?.approval?.used_at) || t(run?.receipt?.at) ||
    (['completed','cancelled','failed'].includes(run?.status) ? (t(run?.updated_date) || t(run?.created_date)) : null);
}
export const isApproved = (run) => !!(run?.approval?.used_at || (run?.audit || []).some(a => a?.event === 'approved'));
export const isDone = (run) => ['completed','cancelled'].includes(run?.status) || isApproved(run);
export const isArchived = (run, now = Date.now()) => !!run?.archived_at || (isDone(run) && finishedAt(run) != null && now - finishedAt(run) >= DAY_MS);
// Main list: only work that still needs attention. Done/approved/archived
// live behind the History toggle — never deleted, owner-scoped by RLS.
export function partitionRuns(runs = [], now = Date.now()) {
  const main = [], history = [];
  for (const r of runs) (isDone(r) || r?.archived_at ? history : main).push(r);
  return { main, history };
}
export function describeRun(run, now = Date.now()) {
  const steps = run?.steps || [];
  const doneSteps = steps.filter(s => s.status === 'completed').length;
  const current = steps.find(s => s.status === 'running') || steps.find(s => s.status === 'pending');
  const failed = steps.find(s => s.status === 'failed');
  const last = [...(run?.audit || [])].reverse().find(a => a?.detail || a?.event);
  const archived = isArchived(run, now);
  const base = { archived, done: isDone(run), approved: isApproved(run) };
  if (archived) return { ...base, label: 'Archived', happened: run.final_summary || last?.detail || 'Finished and moved out of your main list after 24 hours.', why: '', next: 'Nothing needed. It stays in History — nothing was deleted.' };
  switch (run?.status) {
    case 'blocked': return { ...base, label: 'Blocked', happened: last?.detail || `${doneSteps}/${steps.length} steps done, then it stopped.`, why: run.blocked_reason || failed?.error || 'It hit something it cannot do on its own.', next: 'Fix the reason above (connect the account / give permission), then Retry — or Cancel it.' };
    case 'running': case 'queued': return { ...base, label: 'Running', happened: current ? `Working on: ${current.title}` : 'Starting up…', why: '', next: 'Nothing needed — it updates here live. You can Pause or Cancel.' };
    case 'awaiting_approval': return { ...base, label: 'Waiting approval', happened: 'Draft is ready and previewed above. Nothing has been sent yet.', why: '', next: 'Tap Approve to send exactly what you see, or Cancel.' };
    case 'awaiting_input': return { ...base, label: 'Waiting for your answer', happened: run.clarifying_question || 'It asked you a question.', why: '', next: 'Answer below and it continues.' };
    case 'paused': return { ...base, label: 'Paused', happened: last?.detail || 'Paused by you.', why: '', next: 'Tap Resume to continue, or Cancel.' };
    case 'failed': return { ...base, label: 'Failed', happened: failed?.error || last?.detail || 'A step failed.', why: run.blocked_reason || failed?.error || '', next: 'Tap Retry, or delete it from History.' };
    case 'completed': return { ...base, label: 'Done', happened: run.final_summary || last?.detail || `Finished ${doneSteps}/${steps.length} steps.`, why: '', next: 'Nothing needed. It leaves your main list and auto-archives after 24 hours.' };
    case 'cancelled': return { ...base, label: 'Cancelled', happened: last?.detail || 'Cancelled — completed steps are kept.', why: '', next: 'Nothing needed. Delete it any time from History.' };
    default: return { ...base, label: isApproved(run) ? 'Approved' : (run?.status || 'Queued'), happened: last?.detail || run?.plan_summary || 'Waiting to start.', why: run?.blocked_reason || '', next: isApproved(run) ? 'Approved — nothing more needed from you.' : 'Nothing needed right now.' };
  }
}
