// LBC Ultra autonomous goal loop (v2.9.0) + organized task brain.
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
});
export const GOAL_KEY = 'lbcUltraGoal';
import { understandTask, sanitizeUnderstanding, mergeChecklist, formatUnderstanding, checklistProgress } from './taskBrain.js';

const ESSENTIAL = /captcha|verify you are human|rate.?limit|too many requests|sign in|log ?in|password|payment|card details|permission|allow access|two.factor|verification code|otp\b/i;
export function isEssentialBlocker(message = '') { return ESSENTIAL.test(String(message)); }

export function stepsSignature(steps = []) {
  return steps.map(s => [s.type, s.url || '', s.target || '', s.selector || '', s.x ?? '', s.y ?? '', s.toTarget || '',
    s.compose ? String(s.value || '').slice(0, 80) : ''].join(':')).join('|');
}

export function createGoal(goal, now = Date.now(), context = {}) {
  return { goal: String(goal || '').slice(0, 2000), status: 'running', round: 0,
    stepsDone: 0, log: [], startedAt: now, updatedAt: now, question: '',
    lastSignature: '', noProgress: 0, answer: '', researchNotes: [], tabSession: null,
    understanding: understandTask(goal, context) };
}
// Serializable subset persisted to chrome.storage.local for resume.
export function goalSnapshot(state) {
  if (!state) return null;
  const { goal, status, round, stepsDone, log, question, answer, understanding, researchNotes, tabSession } = state;
  return { goal, status, round, stepsDone, log: (log || []).slice(-30), question: question || '', answer: answer || '', understanding: understanding || null, researchNotes: (researchNotes || []).slice(-30), tabSession: tabSession || null };
}
export function resumableGoal(saved) {
  return saved && saved.goal && ['running', 'paused', 'blocked', 'budget'].includes(saved.status)
    ? { ...createGoal(saved.goal), ...saved, status: 'paused' } : null;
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
        stepsDone: state.stepsDone, log: state.log.slice(-12), answer: state.answer || '', understanding: state.understanding, researchNotes: state.researchNotes || [], tabSession: state.tabSession || null }, state.round);
      state.answer = '';
      if (plan?.source !== 'lbc-ai') {
        // Planner down mid-goal: pause resumably instead of pretending or
        // dropping the goal. Caller may run a labelled local fallback.
        return finish('blocked', { error: plan?.error || null,
          question: 'AI planner unavailable — goal saved. Sign in at lbchub.site, then say “continue”.' });
      }
      applyUnderstanding(plan);
      if (plan.done && !plan.steps?.length) return finish('done', { reply: plan.reply || 'Done.' });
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

    const steps = plan.steps.slice(0, limits.maxStepsPerRound);
    const signature = stepsSignature(steps);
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
      for (const l of (r?.log || []).slice(-8)) state.log.push(`${l.status}: ${l.message}`.slice(0, 300));
      const blocked = [...(r?.log || [])].reverse().find(l => l.status === 'blocked');
      if (blocked) {
        lastObservation = { summary: r?.summary || '', blocked: blocked.message,
          log: (r?.log || []).slice(-8).map(l => l.status + ': ' + l.message) };
        if (isEssentialBlocker(blocked.message)) {
          state.question = blocked.message;
          return finish('blocked', { question: blocked.message });
        }
        // Ordinary blocker (element moved, composer not found…): replan
        // from the fresh page and keep going — do NOT hand it to the user.
        progress('↻ That step was blocked (' + String(blocked.message).slice(0, 140) + ') — checking the page and trying another way.');
        if (++state.noProgress > limits.maxNoProgress + 2)
          return finish('blocked', { question: blocked.message });
        continue;
      }
      lastObservation = { summary: r?.summary || '',
        log: (r?.log || []).slice(-8).map(l => l.status + ': ' + l.message),
        resultTitle: r?.result?.title || '',
        researchNotes: state.researchNotes, tabSession: state.tabSession };
    }
    if (finalStep) {
      const draft = before.find(s => s.compose)?.value || finalStep.label || '';
      return finish('ready-approval', { finalStep, beforeSteps: before, draft });
    }
    if (deps.shouldStop?.()) { progress('■ Paused — say “continue” and I’ll pick this goal back up.'); return finish('paused'); }

    // 3) OBSERVE + VERIFY/REPLAN: is the GOAL done, or what's next?
    progress('↻ Checking the page…');
    const page = await deps.observe().catch(() => null);
    const verify = await deps.plan(state.goal, page, { ...lastObservation, round: state.round,
      stepsDone: state.stepsDone, log: state.log.slice(-12), understanding: state.understanding }, state.round, 'verify');
    if (verify?.source !== 'lbc-ai') {
      // Steps ran clean but AI verify is down: don't fake completion and
      // don't lose the goal — pause resumably with what was done.
      return finish('blocked', { error: verify?.error || null,
        question: 'Steps ran, but AI verification is unavailable — goal saved. Say “continue” once lbchub.site is signed in and I’ll check and finish.' });
    }
    applyUnderstanding(verify);
    if (verify.done && !verify.steps?.length) return finish('done', { reply: verify.reply || 'Done.' });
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
