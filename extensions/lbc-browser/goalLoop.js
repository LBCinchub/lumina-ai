// LBC Ultra autonomous goal loop (v2.9.1) + organized task brain.
// One goal from the user -> plan, execute, observe (DOM + screenshot when
// vision is on), replan, and KEEP GOING until the goal is done, ready for
// the single final approval, or blocked on something only the user can
// provide (essential info, CAPTCHA, login/password, payment, permission).
// No approval / no question at every step. Safety: round, step and time
// budgets, no-progress detection, Stop, and a resumable saved state so a
// long task survives the panel closing or a budget pause.
//
// This module is pure orchestration with injected effects (plan / execute /
// observe / progress) so long multi-round tasks are unit-testable without
// Chrome. sidepanel.js supplies the real effects.
export const GOAL_LIMITS = Object.freeze({
  maxRounds: 12,          // plan/execute/observe cycles per budget chunk
  maxSteps: 60,           // executed browser steps per budget chunk
  maxStepsPerRound: 12,   // one plan may not queue an unbounded burst
  maxDurationMs: 10 * 60 * 1000,
  maxNoProgress: 3,       // identical plan / identical blocker repeats
  maxSameBlocked: 2,      // same blocked step: try, replan differently, then stop+ask
});
export const GOAL_KEY = 'lbcUltraGoal';
import { understandTask, sanitizeUnderstanding, mergeChecklist, formatUnderstanding, checklistProgress } from './taskBrain.js';
import { collapseCustomerSearch } from './taskParser.js';
import { estimateFromSources, isEstimateGoal } from './estimate.js';

const ESSENTIAL = /captcha|verify you are human|rate.?limit|too many requests|sign in|log ?in|password|payment|card details|permission|allow access|two.factor|verification code|otp\b/i;
export function isEssentialBlocker(message = '') { return ESSENTIAL.test(String(message)); }

export function stepsSignature(steps = []) {
  return steps.map(s => [s.type, s.url || '', s.target || '', s.selector || '', s.x ?? '', s.y ?? '', s.toTarget || '',
    String(s.value ?? s.query ?? '').slice(0, 80)].join(':')).join('|');
}

export function createGoal(goal, now = Date.now(), context = {}) {
  return { goal: String(goal || '').slice(0, 2000), status: 'running', round: 0,
    stepsDone: 0, log: [], startedAt: now, updatedAt: now, question: '',
    lastSignature: '', noProgress: 0, answer: '', researchNotes: [], tabSession: null,
    blockedCounts: {}, bannedSignatures: [], estimate: null, reviewerRounds: 0, review: null,
    understanding: understandTask(goal, context) };
}
// Serializable subset persisted to chrome.storage.local for resume.
export function goalSnapshot(state) {
  if (!state) return null;
  const { goal, status, round, stepsDone, log, question, answer, understanding, researchNotes, tabSession, blockedCounts, bannedSignatures, estimate, reviewerRounds, review } = state;
  return { goal, status, round, stepsDone, log: (log || []).slice(-30), question: question || '', answer: answer || '', understanding: understanding || null, researchNotes: (researchNotes || []).slice(-30), tabSession: tabSession || null, blockedCounts: blockedCounts || {}, bannedSignatures: bannedSignatures || [], estimate: estimate || null, reviewerRounds: reviewerRounds || 0, review: review || null };
}
export function resumableGoal(saved) {
  return saved && saved.goal && ['running', 'paused', 'blocked', 'budget'].includes(saved.status)
    ? { ...createGoal(saved.goal), ...saved, status: 'paused' } : null;
}


// ---- Reviewer (v2.9.1): planner -> executor -> verifier -> REVIEWER ----
// Lightweight deterministic reviewer, independent of the planner model:
// before anything is called done or ready-for-approval, it checks the
// evidence. Wrong/incomplete -> sent BACK with specific corrections
// (max 2 reviewer rounds, then ask the user). It never approves a
// final submit itself — that stays the user's one approval.
export function reviewGoal(state, { pageText = '', finalStep = null } = {}) {
  const issues = [];
  const log = (state?.log || []).join('\n');
  const est = state?.estimate || null;
  const estimateGoal = isEstimateGoal(state?.goal || '') || !!est;
  if (estimateGoal) {
    const customerProven = /filtered customers by .*opened the matching customer/i.test(log)
      || (/estimate|invoice/i.test(pageText) && /customer/i.test(pageText) && /new estimate|vehicle/i.test(pageText));
    if (!customerProven)
      issues.push('Customer not proven open: use customerSearch (filter by name/phone, click matching card) and verify the profile/estimate shows that customer.');
    if (!est || est.partPrice === null || est.partPrice === undefined)
      issues.push('Part market price missing: research it on the research tab, carry the value back, fill the part line.');
    if (!est || est.laborHours === null || est.laborHours === undefined)
      issues.push('Labor hours missing: check hours needed for this job.');
    if (!est || est.laborRate === null || est.laborRate === undefined)
      issues.push('LBC Auto labor rate ($/hr) missing: read it from LBC Auto (form/settings/page) — do not invent it.');
    if (est?.complete) {
      const hay = (pageText + '\n' + log).replace(/[$,]/g, '');
      const hasMoney = v => new RegExp('(^|[^0-9])' + v.toFixed(2).replace('.', '\\.') + '([^0-9]|$)').test(hay);
      // Part + labour lines verified; subtotal may be tax-inclusive on
      // the real form, so it is not required literally.
      const missingTotals = [est.partTotal, est.laborTotal].filter(v => !hasMoney(v));
      if (missingTotals.length)
        issues.push('Totals not verified on the form: expected part ' + est.partTotal?.toFixed(2)
          + ', labour ' + est.laborHours + 'hr x ' + est.laborRate + ' = ' + est.laborTotal?.toFixed(2)
          + ', subtotal ' + est.subtotal?.toFixed(2) + ' — fill part + labour lines and read the form back.');
    }
  }
  const checklist = state?.understanding?.checklist || [];
  const open = estimateGoal ? checklist.filter(c => c.status === 'blocked') : [];
  if (open.length) issues.push('Checklist has blocked item(s): ' + open.map(c => c.label).join('; '));
  if ((state?.bannedSignatures || []).length && /blocked/i.test(log.split('\n').slice(-3).join('\n')))
    issues.push('Last steps blocked — change strategy before calling this ready.');
  return { ok: issues.length === 0, issues,
    verdict: issues.length === 0 ? 'Reviewer: checks pass — ready for your approval.'
      : 'Reviewer sent it back: ' + issues.join(' ') };
}
// deps: {
//   plan(goal, page, observation, round) -> {source, reply, question, done, steps, error}
//   execute(steps) -> {log:[{status,message}], summary, result}
//   observe() -> page {title,url,text,elements,screenshot?,visionNote?}
//   onProgress(text), shouldStop() -> bool, now() -> ms,
//   initialSteps?, initialReply?, limits?
// }
// Returns {status:'done'|'ready-approval'|'blocked'|'paused'|'budget'|'failed',
//          state, reply, question, finalStep, beforeSteps, draft}
export async function runGoalLoop(goalText, deps) {
  const limits = { ...GOAL_LIMITS, ...(deps.limits || {}) };
  const now = deps.now || Date.now;
  const state = deps.state && deps.state.goal ? deps.state : createGoal(goalText, now());
  state.status = 'running'; state.startedAt = now();
  const progress = t => { try { deps.onProgress?.(t); } catch {} };
  const finish = (status, extra = {}) => {
    state.status = status; state.updatedAt = now();
    return { status, state, reply: extra.reply || '', question: extra.question || '',
      finalStep: extra.finalStep || null, beforeSteps: extra.beforeSteps || [],
      draft: extra.draft || '', error: extra.error || null };
  };
  let pendingSteps = deps.initialSteps?.length ? deps.initialSteps : null;
  let lastObservation = deps.observation || null;
  const applyUnderstanding = plan => {
    if (!plan?.understanding) return;
    const u = sanitizeUnderstanding(plan.understanding, state.understanding);
    if (u) { u.checklist = mergeChecklist(state.understanding?.checklist || [], u.checklist);
      state.understanding = u;
      const pr = checklistProgress(u);
      if (pr.total) progress('🧭 Plan progress: ' + pr.done + '/' + pr.total + ' — '
        + u.checklist.map(c => (c.status === 'done' ? '☑' : c.status === 'doing' ? '◐' : '☐') + ' ' + c.label).join(' · ')); }
  };
  const refreshEstimate = (pageText = '') => {
    if (!isEstimateGoal(state.goal) && !state.estimate) return null;
    const prev = state.estimate?.breakdown || '';
    state.estimate = estimateFromSources({ goal: state.goal, pageText,
      researchNotes: state.researchNotes || [], prior: state.estimate });
    if (state.estimate.breakdown !== prev)
      progress('🧮 Estimate math: ' + state.estimate.breakdown
        + (state.estimate.missing.length ? ' — still need: ' + state.estimate.missing.join(', ') : ' — ready to fill/verify totals'));
    return state.estimate;
  };
  refreshEstimate();
  const runReviewer = (pageText, finalStep) => {
    const review = reviewGoal(state, { pageText, finalStep });
    state.review = review;
    progress((review.ok ? '🔎 ' : '🔎 ') + review.verdict);
    return review;
  };
  if (state.understanding && !state.announced) { state.announced = true; progress(formatUnderstanding(state.understanding)); }
  if (deps.initialReply) progress(deps.initialReply);

  while (true) {
    if (deps.shouldStop?.()) { progress('■ Paused — say “continue” and I’ll pick this goal back up.'); return finish('paused'); }
    if (state.round >= limits.maxRounds || state.stepsDone >= limits.maxSteps ||
        now() - state.startedAt >= limits.maxDurationMs) {
      progress(`⏸ I’ve done ${state.stepsDone} steps on this goal and hit my safety budget for one run. Say “continue” and I’ll keep going from here — no need to re-explain.`);
      return finish('budget');
    }
    state.round++;

    // 1) PLAN (or use the caller's first plan / corrective steps).
    let plan;
    if (pendingSteps) { plan = { source: 'lbc-ai', steps: pendingSteps, reply: '', done: false }; pendingSteps = null; }
    else {
      const page = await deps.observe().catch(() => null);
      plan = await deps.plan(state.goal, page, { ...lastObservation, round: state.round,
        stepsDone: state.stepsDone, log: state.log.slice(-12), answer: state.answer || '', understanding: state.understanding, researchNotes: state.researchNotes || [], tabSession: state.tabSession || null, estimate: state.estimate || null, bannedSignatures: state.bannedSignatures || [] }, state.round);
      state.answer = '';
      if (plan?.source !== 'lbc-ai') {
        // Planner down mid-goal: pause resumably instead of pretending or
        // dropping the goal. Caller may run a labelled local fallback.
        return finish('blocked', { error: plan?.error || null,
          question: 'AI planner unavailable — goal saved. Sign in at lbchub.site, then say “continue”.' });
      }
      applyUnderstanding(plan);
      if (plan.done && !plan.steps?.length) {
        if (isEstimateGoal(state.goal)) {
          const review = runReviewer(page?.text || '', null);
          if (!review.ok) {
            if (++state.reviewerRounds > 2)
              return finish('blocked', { question: review.verdict + ' Tell me the missing piece, then say “continue”.' });
            lastObservation = { summary: 'Reviewer rejected done claim.', reviewIssues: review.issues,
              instruction: 'Not done yet. Fix: ' + review.issues.join(' ') };
            continue;
          }
        }
        return finish('done', { reply: plan.reply || 'Done.' });
      }
      if (plan.reply) progress(plan.reply);
      if (plan.question && !plan.steps?.length) {
        state.question = plan.question;
        return finish('blocked', { question: plan.question });
      }
      if (!plan.steps?.length) {
        // AI gave no steps and didn't say done: one replan nudge, then stop
        // honestly instead of spinning or asking the user to drive.
        if (++state.noProgress >= limits.maxNoProgress)
          return finish('failed', { reply: plan.reply || 'I could not find a next step for this goal on the current page.' });
        lastObservation = { summary: 'No steps returned; goal not confirmed done. Choose concrete next steps or set done=true with evidence.' };
        continue;
      }
    }

    const steps = collapseCustomerSearch(plan.steps).slice(0, limits.maxStepsPerRound);
    const signature = stepsSignature(steps);
    // Anti-loop (v2.9.1): a signature that already blocked twice is
    // BANNED — if the planner sends it again, do not execute it a third
    // time. Stop and ask, with the exact blocker, instead of looping
    // plan 1/5 like the live video.
    if (signature && (state.bannedSignatures || []).includes(signature)) {
      progress('✕ That exact step already blocked twice — I will not run it again.');
      return finish('blocked', { question: 'That step blocked twice (' + (state.lastBlocked || 'see log')
        + '). I stopped instead of looping. Tell me what you see on the page, or the exact name/phone/field to use, and say “continue”.' });
    }
    if (signature && signature === state.lastSignature) {
      if (++state.noProgress >= limits.maxNoProgress) {
        progress('✕ The same step keeps not changing the page — stopping instead of looping. The goal is saved; tell me what you see, or say “continue” to retry.');
        return finish('blocked', { question: 'Same step repeated without progress. What do you see on the page?' });
      }
    } else state.noProgress = 0;
    state.lastSignature = signature;

    // 2) EXECUTE — everything up to (not including) the final irreversible
    // step, autonomously. Final post/submit/send/purchase = ready approval.
    const finalIdx = steps.findIndex(s => s.finalSubmit);
    const before = finalIdx >= 0 ? steps.slice(0, finalIdx) : steps;
    const finalStep = finalIdx >= 0 ? steps[finalIdx] : null;
    if (before.length) {
      progress(`▶ ${before.map(s => s.label || s.type).join(' → ')}`);
      const r = await deps.execute(before);
      state.stepsDone += before.length;
      // Multi-tab memory: values researched on another tab (market part/
      // labor prices) are carried back and handed to the planner every
      // round, so the estimate gets filled instead of re-researched.
      if (r?.researchNotes?.length) state.researchNotes = r.researchNotes.slice(-30);
      if (r?.tabSession) state.tabSession = r.tabSession;
      refreshEstimate(r?.result?.text || '');
      for (const l of (r?.log || []).slice(-8)) state.log.push(`${l.status}: ${l.message}`.slice(0, 300));
      const blocked = [...(r?.log || [])].reverse().find(l => l.status === 'blocked');
      if (blocked) {
        lastObservation = { summary: r?.summary || '', blocked: blocked.message,
          log: (r?.log || []).slice(-8).map(l => l.status + ': ' + l.message) };
        if (isEssentialBlocker(blocked.message)) {
          state.question = blocked.message;
          return finish('blocked', { question: blocked.message });
        }
        // Ordinary blocker: replan a DIFFERENT way — but the same
        // blocked step at most twice total (v2.9.1). Second time, its
        // signature is banned and the planner is told explicitly; a
        // third identical plan stops and asks (gate above).
        state.blockedCounts = state.blockedCounts || {};
        const bKey = signature; // same step, whatever the message wording
        state.blockedCounts[bKey] = (state.blockedCounts[bKey] || 0) + 1;
        state.lastBlocked = blocked.message;
        const times = state.blockedCounts[bKey];
        if (times >= limits.maxSameBlocked && signature
          && !(state.bannedSignatures || []).includes(signature))
          state.bannedSignatures = [...(state.bannedSignatures || []), signature].slice(-8);
        lastObservation = { ...lastObservation, blockedTimes: times,
          mustUseDifferentStrategy: times >= 1,
          instruction: 'That exact step blocked ' + times + 'x. Do NOT repeat it. Use a different strategy: '
            + 'customerSearch step for customer lookup (filter input + matching card), click by visible label, '
            + 'type into the named field, or read the page first. Banned signatures are in the observation.' };
        progress('↻ That step was blocked (' + String(blocked.message).slice(0, 140) + ') — '
          + (times >= limits.maxSameBlocked
            ? 'that is twice, so that exact step is banned; trying a different way.'
            : 'checking the page and trying another way.'));
        state.blockedTotal = (state.blockedTotal || 0) + 1;
        if (state.blockedTotal >= 4 || ++state.noProgress > limits.maxNoProgress + 2)
          return finish('blocked', { question: 'Steps keep blocking (' + blocked.message + '). I stopped instead of looping — tell me what you see, then say “continue”.' });
        continue;
      }
      lastObservation = { summary: r?.summary || '',
        log: (r?.log || []).slice(-8).map(l => l.status + ': ' + l.message),
        resultTitle: r?.result?.title || '',
        researchNotes: state.researchNotes, tabSession: state.tabSession };
    }
    if (finalStep) {
      // Reviewer gate: not ready until checks pass. Sent back with
      // corrections (max 2 rounds), then ask — never present a wrong
      // estimate/post as ready.
      const pageNow = await deps.observe().catch(() => null);
      refreshEstimate(pageNow?.text || '');
      const review = runReviewer(pageNow?.text || '', finalStep);
      if (!review.ok) {
        if (++state.reviewerRounds > 2)
          return finish('blocked', { question: review.verdict + ' Tell me the missing piece, then say “continue”.' });
        lastObservation = { summary: 'Reviewer rejected ready state.', reviewIssues: review.issues,
          instruction: 'Fix exactly these reviewer issues, then return the final step again: ' + review.issues.join(' ') };
        continue;
      }
      const draft = before.find(s => s.compose)?.value || finalStep.label || '';
      return finish('ready-approval', { finalStep, beforeSteps: before, draft });
    }
    if (deps.shouldStop?.()) { progress('■ Paused — say “continue” and I’ll pick this goal back up.'); return finish('paused'); }

    // 3) OBSERVE + VERIFY/REPLAN: is the GOAL done, or what's next?
    progress('↻ Checking the page…');
    const page = await deps.observe().catch(() => null);
    refreshEstimate(page?.text || '');
    const verify = await deps.plan(state.goal, page, { ...lastObservation, round: state.round,
      stepsDone: state.stepsDone, log: state.log.slice(-12), understanding: state.understanding }, state.round, 'verify');
    if (verify?.source !== 'lbc-ai') {
      // Steps ran clean but AI verify is down: don't fake completion and
      // don't lose the goal — pause resumably with what was done.
      return finish('blocked', { error: verify?.error || null,
        question: 'Steps ran, but AI verification is unavailable — goal saved. Say “continue” once lbchub.site is signed in and I’ll check and finish.' });
    }
    applyUnderstanding(verify);
    if (verify.done && !verify.steps?.length) {
      const review = runReviewer(page?.text || '', null);
      if (!review.ok && (isEstimateGoal(state.goal) || review.issues.length)) {
        if (++state.reviewerRounds > 2)
          return finish('blocked', { question: review.verdict + ' Tell me the missing piece, then say “continue”.' });
        lastObservation = { summary: 'Reviewer rejected done claim.', reviewIssues: review.issues,
          instruction: 'Not done yet. Fix: ' + review.issues.join(' ') };
        continue;
      }
      return finish('done', { reply: verify.reply || 'Done.' });
    }
    if (verify.question && !verify.steps?.length) {
      state.question = verify.question;
      return finish('blocked', { question: verify.question });
    }
    if (verify.steps?.length) {
      if (verify.reply) progress(verify.reply);
      pendingSteps = verify.steps; // loop: execute corrective/next steps
      continue;
    }
    if (verify.reply) progress(verify.reply);
    if (++state.noProgress >= limits.maxNoProgress)
      return finish('failed', { reply: verify.reply || 'I could not confirm this goal finished.' });
    lastObservation = { summary: 'Goal not confirmed done and no next steps given. Inspect the page and either finish with evidence or give the next concrete steps.' };
  }
}
