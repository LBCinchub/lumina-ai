// LBC Ultra tab discipline (v2.9.1).
//
// Live failure (v2.8.0, invoice task): user in LBC Auto asked for an
// invoice for an existing customer — check market part/labor prices,
// come back, put them in the estimate. The agent did part of it, got
// stuck, kept opening/closing and switching back to LBC Ultra
// (lbchub.site) instead of LBC Auto, clicking around, mouse vanishing.
//
// Root causes fixed here:
//  1. No tab roles: an "open" step navigated THE task tab, so checking
//     the market destroyed the invoice tab; the planner bridge tab and
//     whatever tab happened to be active then became "the page".
//  2. Returning "opened" the work site again (reload = lost form state).
//  3. No anti-loop on tab switching, no memory of researched values.
//  4. Screenshot + full DOM on every observe round = slow.
//
// Model: ONE work tab (pinned home — the invoice/estimate/composer),
// ONE research tab (market checks, reused, never spawns a pile), ONE
// bridge tab (lbchub.site planner, background only, NEVER activated).
// Research values are carried back in researchNotes. Pure + testable;
// background.js supplies the real chrome.tabs effects.
export const TAB_SESSION_KEY = 'lbcTabSession';
export const BRIDGE_HOST_RE = /(^|\.)lbchub\.site$/i;
const WORK_GOAL_RE = /\b(invoice|estimate|quote|customer|order|form|composer|post|dashboard|appointment|booking|cart|checkout|auto|garage|repair)\b/i;
const WORK_FIELD_RE = /\b(invoice|estimate|labor|labour|part|price|quantity|qty|total|subtotal|customer|amount|rate|hours?)\b/i;

export function hostOf(url = '') {
  try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; }
}
export function isBridgeUrl(url = '') { return BRIDGE_HOST_RE.test(hostOf(url)); }
export function sameSite(a = '', b = '') {
  const ha = hostOf(a), hb = hostOf(b);
  return !!ha && ha === hb;
}
export function goalEstablishesWork(goal = '', workUrl = '') {
  // Starting on a real app page with a work goal = that tab is home and
  // must never be navigated away (invoice form state lives there).
  if (!workUrl || /^chrome:|^about:|^https?:\/\/(www\.)?google\./i.test(workUrl)) return false;
  return WORK_GOAL_RE.test(String(goal));
}
export function createTabSession({ goal = '', workTabId = null, workUrl = '', workTitle = '' } = {}) {
  return {
    goal: String(goal).slice(0, 2000),
    work: workTabId ? { tabId: workTabId, url: workUrl, title: workTitle } : null,
    research: null,          // {tabId,url,title}
    bridge: null,            // {tabId} planner only, never activated
    established: goalEstablishesWork(goal, workUrl),
    currentRole: 'work',
    switches: [],            // [{role,tabId,url,at}] anti-loop evidence
    switchStreak: 0,
    researchNotes: [],       // values carried back to the work tab
    cursor: { x: 500, y: 500 }, // 0-1000 relative, survives navigation
    createdAt: Date.now(),
  };
}
// Decide what an open/search step may do. Never navigate the established
// work tab away; never bring the bridge (LBC Ultra home) to the front
// mid-task; returning to work = activate the exact tab, no reload.
export function classifyOpen(session, step = {}) {
  const url = step.url || '';
  const role = step.tabRole;
  if (role === 'bridge' || (isBridgeUrl(url) && session?.work && !sameSite(session.work.url, url) && !step.explicit))
    return { action: 'bridge-noop', url, reason: 'LBC Ultra planner runs in the background — staying on your work tab.' };
  if (role === 'work') {
    if (session?.work && sameSite(session.work.url, url) && !step.forceNavigate)
      return { action: 'activate-work', url, reason: 'Back to your exact work tab (no reload, form kept).' };
    return { action: 'navigate-work', url, reason: 'Opening in your work tab.' };
  }
  if (session?.work && sameSite(session.work.url, url) && session.established && !step.forceNavigate)
    return { action: 'activate-work', url, reason: 'Back to your exact work tab (no reload, form kept).' };
  if (role === 'research' || step.type === 'search' && session?.established
      || session?.established && session.work && !sameSite(session.work.url, url)) {
    if (session.research && sameSite(session.research.url, url))
      return { action: 'navigate-research', url, reason: 'Checking in the research tab — your work tab stays untouched.' };
    return { action: session.research ? 'navigate-research' : 'open-research', url,
      reason: 'Checking in a separate research tab — your work tab stays untouched.' };
  }
  // Not established yet: a plain "open X" adopts X as the work tab.
  return { action: 'navigate-work', url, reason: 'Opening in your work tab.' };
}
// Which tab a non-open step runs on. Mutating steps default to where the
// agent currently is (research right after a market open), EXCEPT fields
// that clearly belong to the work form (estimate/labor/total/customer…)
// which always go home. Explicit tabRole always wins.
export function stepTabRole(session, step = {}) {
  if (step.tabRole === 'research' || step.tabRole === 'work') return step.tabRole;
  if (step.type === 'customerSearch') return 'work'; // customer filter/card lives on the work tab
  if (['type', 'fill', 'composeDraft'].includes(step.type)
      && WORK_FIELD_RE.test([step.target, step.label].filter(Boolean).join(' '))
      && session?.established) return 'work';
  if (step.type === 'read') return session?.currentRole || 'work';
  return session?.currentRole || 'work';
}
export function recordSwitch(session, role, tabId, url = '', now = Date.now()) {
  if (!session) return false;
  const last = session.switches[session.switches.length - 1];
  if (last && last.role === role && last.tabId === tabId) return false; // no-op, not a switch
  session.switches.push({ role, tabId, url, at: now });
  session.switches = session.switches.slice(-12);
  session.currentRole = role;
  session.switchStreak = (session.switchStreak || 0) + 1;
  return detectSwitchLoop(session.switches, session.switchStreak);
}
export function recordProductive(session) {
  // A step that actually did work (typed/clicked/read values) breaks any
  // switching streak — one trip out + one trip back is normal workflow.
  if (session) session.switchStreak = 0;
}
export function detectSwitchLoop(switches = [], streak = 0) {
  if (streak >= 5) return true; // 5 switches, nothing productive between
  const roles = switches.slice(-6).map(s => s.role);
  if (roles.length >= 6) {
    const [a, b] = roles;
    if (a !== b && roles.every((r, i) => r === (i % 2 ? b : a))) return true; // A B A B A B
  }
  const recent = switches.filter(s => switches.length && s.at >= switches[switches.length - 1].at - 20000);
  return recent.length >= 6 && streak >= 4;
}
// Carry researched values back: prices, labor hours/rates, totals with a
// short context snippet, deduped. This is what goes into the estimate.
export function extractResearchValues(text = '', sourceUrl = '') {
  const clean = String(text).replace(/\s+/g, ' ');
  const out = [], seen = new Set();
  const patterns = [
    /\$\s?\d[\d,]*(?:\.\d{2})?/g,
    /\b\d[\d,]*(?:\.\d+)?\s?(?:CAD|USD|dollars?)\b/gi,
    /\b\d+(?:\.\d+)?\s?(?:hours?|hrs?)\b/gi,
    /\b\d+(?:\.\d+)?\s?\/\s?(?:hr|hour)\b/gi,
  ];
  for (const re of patterns) {
    for (const m of clean.matchAll(re)) {
      const value = m[0].replace(/\s+/g, ' ').trim();
      const key = value.toLowerCase().replace(/[$,]/g, '').replace(/\s*(cad|usd|dollars?)$/, ''); // $189.99 == 189.99 CAD
      if (seen.has(key)) continue;
      seen.add(key);
      const at = Math.max(0, m.index - 60);
      out.push({ value, context: clean.slice(at, m.index + value.length + 60).trim().slice(0, 160),
        source: hostOf(sourceUrl) || sourceUrl.slice(0, 80) });
      if (out.length >= 20) return out;
    }
  }
  return out;
}
export function mergeResearchNotes(existing = [], text = '', sourceUrl = '') {
  const notes = [...(existing || [])];
  const seen = new Set(notes.map(n => (n.value + '|' + n.source).toLowerCase()));
  for (const n of extractResearchValues(text, sourceUrl)) {
    const key = (n.value + '|' + n.source).toLowerCase();
    if (!seen.has(key)) { notes.push(n); seen.add(key); }
  }
  return notes.slice(-30);
}
export function formatResearchNotes(notes = []) {
  if (!notes.length) return '';
  return notes.map(n => `${n.value} (${n.context}${n.source ? ' — ' + n.source : ''})`).join('; ').slice(0, 2000);
}
// Faster observation: DOM + element map first (fast, exact labels/coords).
// Screenshot only when it earns its cost: vision on AND (blocked/not
// found, sparse DOM, canvas-like page, or explicit first look), and not
// more than once per few seconds on the same page.
export function needsScreenshot({ visionOn = false, page = null, blocked = false,
  firstObserve = false, lastShotAt = 0, lastShotUrl = '', now = Date.now() } = {}) {
  if (!visionOn || page?.hasPassword) return { shot: false, reason: visionOn ? 'password page' : 'vision off' };
  const sparse = !page || (page.elements || []).length < 5 || String(page.text || '').length < 200;
  if (!blocked && !sparse && !firstObserve) return { shot: false, reason: 'DOM is enough — faster' };
  if (page?.url && page.url === lastShotUrl && now - lastShotAt < 8000 && !blocked)
    return { shot: false, reason: 'recent screenshot of this page' };
  return { shot: true, reason: blocked ? 'blocked step' : sparse ? 'sparse DOM' : 'first look' };
}
export function isFreshPageCache(entry, tabId, url, now = Date.now(), ttlMs = 2500) {
  return !!(entry && entry.tabId === tabId && entry.url === url && now - entry.at < ttlMs && entry.page);
}
export function clampCursor(pos = {}) {
  const c = v => Number.isFinite(v) ? Math.min(1000, Math.max(0, Math.round(v))) : 500;
  return { x: c(pos.x), y: c(pos.y) };
}
export function sessionSummary(session) {
  if (!session) return null;
  return { workUrl: session.work?.url || '', workTitle: session.work?.title || '',
    researchUrl: session.research?.url || '', currentRole: session.currentRole,
    established: !!session.established,
    researchNotes: formatResearchNotes(session.researchNotes || []) };
}
