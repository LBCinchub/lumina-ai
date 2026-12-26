// LBC Ultra task brain (v2.8.0) — organized automation.
// Every goal is understood BEFORE acting: intent, goal, entities,
// constraints, a plan checklist, success criteria and unknowns. The AI
// planner refines this each round (sanitizeUnderstanding); the local
// understanding below is the instant, honest starting point and the
// fallback when AI is unreachable. Checklist state is persisted with the
// goal so progress survives panel close / budget pause / resume.
const SITES = [
  [/\bfacebook\b|\bfb\b/i, 'Facebook', 'https://www.facebook.com'],
  [/\bgithub\b|\bgit hub\b/i, 'GitHub', 'https://github.com'],
  [/\bgmail\b/i, 'Gmail', 'https://mail.google.com'],
  [/\byoutube\b/i, 'YouTube', 'https://www.youtube.com'],
  [/\binstagram\b/i, 'Instagram', 'https://www.instagram.com'],
  [/\blbc( ultra| hub| ai| network)?\b/i, 'LBC Ultra', 'https://lbchub.site'],
];
export function detectIntent(text = '') {
  const t = String(text).toLowerCase();
  if (/\b(estimate|invoice|quote)\b/.test(t) && /\b(customer|part|labor|labour|repair|auto|vehicle|car)\b/.test(t)) return 'estimate';
  if (/\b(post|publish|share)\b/.test(t) && /\b(facebook|page|post|update)\b/.test(t)) return 'compose-post';
  if (/\b(video|picture|image|photo)\b/.test(t) && /\b(make|generate|create|post)\b/.test(t)) return 'media-post';
  if (/\b(drag|drop|move the mouse|hover|right.?click|double.?click|scroll)\b/.test(t)) return 'mouse-control';
  if (/\b(fix|code|push|pull request|pr\b|repo)\b/.test(t)) return 'code-change';
  if (/\b(check|read|summar|look|see|what)\b/.test(t)) return 'inspect';
  if (/\b(open|go to|visit)\b/.test(t)) return 'navigate';
  if (/\b(search|find|google)\b/.test(t)) return 'search';
  if (/\b(fill|type|write|enter)\b/.test(t)) return 'fill-form';
  if (/\b(buy|order|book|pay|checkout)\b/.test(t)) return 'transaction';
  return 'general-task';
}
export function understandTask(text = '', context = {}) {
  const goal = String(text || '').trim().slice(0, 2000);
  const intent = detectIntent(goal);
  const site = SITES.find(([re]) => re.test(goal));
  const url = (goal.match(/https?:\/\/[^\s)]+/) || [])[0] || site?.[2] || context.page?.url || '';
  const entities = {
    site: site?.[1] || '', url,
    page: context.page?.title ? String(context.page.title).slice(0, 200) : '',
    quoted: (goal.match(/["“]([^"”]{2,300})["”]/) || [])[1] || '',
  };
  const constraints = [
    'Keep going until done or ready — do not ask step by step',
    'Ask approval once, only before the final post/submit/send/purchase',
    'Never type passwords, payment details or one-time codes',
    'Stop for CAPTCHA/login/payment/permission — never bypass',
  ];
  if (/don'?t post|do not post|draft only|just draft/i.test(goal)) constraints.push('Draft only — do not publish');
  if (/exactly|verbatim|word for word/i.test(goal)) constraints.push('Use the exact wording given');
  const base = {
    'compose-post': ['Open the right page/composer', 'Write the draft (generated, never copy the instruction)', 'Attach media if asked', 'Verify the draft is in the composer exactly once', 'Ready preview → your final approval'],
    'media-post': ['Generate the picture/video from the saved business profile', 'Write the caption', 'Open composer and attach media', 'Verify draft + media in composer', 'Ready preview → your final approval'],
    'mouse-control': ['See the page (elements + screenshot if vision on)', 'Move the LBC cursor to the target', 'Click/drag/scroll as asked', 'Verify the page changed as expected'],
    'code-change': ['Inspect the repo/code first, remove duplicates before adding', 'Plan the change', 'Branch + pull request (never push main, never auto-merge)', 'Ready preview → your final approval'],
    inspect: ['Open/read the right page', 'Check the actual state', 'Report what is really there'],
    navigate: ['Open the site', 'Verify it loaded'],
    search: ['Search as asked', 'Read the results', 'Report the useful findings'],
    'fill-form': ['Find the right fields', 'Fill them (never secrets)', 'Verify values before any submit', 'Ready preview → your final approval'],
    transaction: ['Find the right item/option', 'Prepare everything to ready position', 'Verify price/details', 'Ready preview → your final approval before paying/booking'],
    estimate: ['Find the existing customer (filter by name/phone, open the matching card)',
      'Open the New Estimate for that customer and vehicle',
      'Check the market price of the part (research tab)',
      'Put the part price into the LBC Auto estimate part line',
      'Check labor hours needed for the job',
      'Labour line = hours x LBC Auto rate; fill it in',
      'Verify part + labour totals on the form',
      'Ready preview -> your final approval (nothing saved/submitted before)'],
    'general-task': ['Understand the goal and current page', 'Plan the steps', 'Execute and observe after each round', 'Replan around ordinary blockers', 'Verify done with evidence, or ready for final approval'],
  }[intent];
  return {
    intent, goal, entities, constraints,
    checklist: base.map((label, i) => ({ id: 'c' + (i + 1), label, status: 'pending' })),
    successCriteria: intent === 'compose-post' || intent === 'media-post'
      ? 'Draft verified in the composer, nothing posted until user approves'
      : intent === 'estimate'
      ? 'Estimate form shows the customer, part line at market price, labour line = hours x LBC Auto rate, and verified totals — ready preview, nothing saved/submitted before approval'
      : 'Goal outcome visible on the page (evidence), not just steps attempted',
    unknowns: [],
    approvalAtEnd: ['compose-post', 'media-post', 'code-change', 'fill-form', 'transaction', 'estimate'].includes(intent),
  };
}
const STATUSES = ['pending', 'doing', 'done', 'blocked'];
export function sanitizeUnderstanding(raw, fallback) {
  if (!raw || typeof raw !== 'object') return fallback || null;
  const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
  const list = (v, n, len) => Array.isArray(v) ? v.slice(0, n).map(x => String(x).slice(0, len)).filter(Boolean) : [];
  const checklist = Array.isArray(raw.checklist) ? raw.checklist.slice(0, 12)
    .map((c, i) => ({ id: str(c?.id, 20) || 'c' + (i + 1), label: str(c?.label, 200),
      status: STATUSES.includes(c?.status) ? c.status : 'pending' })).filter(c => c.label) : [];
  return {
    intent: str(raw.intent, 60) || fallback?.intent || 'general-task',
    goal: str(raw.goal, 2000) || fallback?.goal || '',
    entities: raw.entities && typeof raw.entities === 'object'
      ? Object.fromEntries(Object.entries(raw.entities).slice(0, 12)
          .map(([k, v]) => [String(k).slice(0, 40), String(v).slice(0, 300)]))
      : (fallback?.entities || {}),
    constraints: list(raw.constraints, 10, 200).length ? list(raw.constraints, 10, 200) : (fallback?.constraints || []),
    checklist: checklist.length ? checklist : (fallback?.checklist || []),
    successCriteria: str(raw.successCriteria, 400) || fallback?.successCriteria || '',
    unknowns: list(raw.unknowns, 8, 200),
    approvalAtEnd: raw.approvalAtEnd !== undefined ? !!raw.approvalAtEnd : !!fallback?.approvalAtEnd,
    calculations: raw.calculations && typeof raw.calculations === 'object'
      ? Object.fromEntries(Object.entries(raw.calculations).slice(0, 16)
          .map(([k, v]) => [String(k).slice(0, 40),
            typeof v === 'number' && Number.isFinite(v) ? v : String(v).slice(0, 200)]))
      : (fallback?.calculations || {}),
  };
}
// Merge a planner checklist update into existing state by id, then label.
export function mergeChecklist(current = [], update = []) {
  if (!update.length) return current;
  const byId = new Map(update.map(c => [c.id, c]));
  const byLabel = new Map(update.map(c => [c.label.toLowerCase(), c]));
  const merged = current.map(c => {
    const u = byId.get(c.id) || byLabel.get(c.label.toLowerCase());
    return u ? { ...c, label: u.label || c.label, status: u.status } : c;
  });
  for (const u of update)
    if (!merged.some(c => c.id === u.id || c.label.toLowerCase() === u.label.toLowerCase())) merged.push(u);
  return merged.slice(0, 12);
}
export function formatUnderstanding(u) {
  if (!u) return '';
  const icon = { done: '☑', doing: '◐', blocked: '⚠', pending: '☐' };
  const lines = ['🎯 Goal: ' + u.goal];
  if (u.entities?.site) lines.push('📍 Where: ' + u.entities.site + (u.entities.url ? ' (' + u.entities.url + ')' : ''));
  lines.push('🧭 Plan:');
  for (const c of u.checklist || []) lines.push('  ' + (icon[c.status] || '☐') + ' ' + c.label);
  if (u.successCriteria) lines.push('✅ Done means: ' + u.successCriteria);
  return lines.join('\n');
}
export function checklistProgress(u) {
  const list = u?.checklist || [];
  return { done: list.filter(c => c.status === 'done').length, total: list.length };
}
