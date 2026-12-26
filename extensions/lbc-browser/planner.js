// LBC Ultra task planner. No API keys in extension: calls lbchub.site
// Base44 function lbcExtensionPlan -> lbc-ai-api.
// ROOT CAUSE (2026-12-24): Base44 auth token lives in the lbchub.site page's
// localStorage (src/lib/app-params.js: base44_access_token) and the SDK sends
// it as a header. This extension fetch sends only cookies
// (credentials:'include'), so the function sees no authenticated user; and
// the old code swallowed every non-401 failure (catch{} / fallthrough) into
// a silent local parse whose unknown-intent branch was a Google search.
// Now: every failure is returned visibly with a reason + next step, local
// deterministic control runs regardless, and nothing silently searches.
// Server-side fix needed (site track): authenticate extension requests
// (cookie session or page-bridge planner call) — do NOT copy the page token
// into extension storage.
import { parseIntent, routeRequest, RISKY, isFinalStep, normalizeStep, collapseCustomerSearch, STEP_TYPES } from './taskParser.js';
import { sanitizeUnderstanding } from './taskBrain.js';
import { MOUSE_TYPES, clamp1000 } from './mouse.js';
export { routeRequest };
export const PLAN_URL = 'https://lbchub.site/functions/lbcExtensionPlan';
const TYPES = STEP_TYPES; // canonical types only — aliases normalized below
export function sanitizeSteps(raw) {
  if (!Array.isArray(raw)) return [];
  // Normalize aliases FIRST (mouse_click / action / text...): an alias
  // must never be dropped here or reach the executor as "Unknown step".
  // Then collapse click-search-box + type-name into customerSearch.
  return collapseCustomerSearch(raw.slice(0, 20).map(normalizeStep).filter(Boolean)).map(s => ({
    type: s.type,
    url: typeof s.url === 'string' ? s.url.slice(0, 2000) : undefined,
    query: typeof s.query === 'string' ? s.query.slice(0, 500) : undefined,
    target: typeof s.target === 'string' ? s.target.slice(0, 300) : undefined,
    selector: typeof s.selector === 'string' ? s.selector.slice(0, 300) : undefined,
    x: clamp1000(s.x), y: clamp1000(s.y),
    toX: clamp1000(s.toX), toY: clamp1000(s.toY),
    toTarget: typeof s.toTarget === 'string' ? s.toTarget.slice(0, 300) : undefined,
    toSelector: typeof s.toSelector === 'string' ? s.toSelector.slice(0, 300) : undefined,
    button: ['left','right','middle'].includes(s.button) ? s.button : undefined,
    clickCount: Number.isFinite(s.clickCount) ? Math.min(3, Math.max(1, Math.round(s.clickCount))) : undefined,
    deltaY: Number.isFinite(s.deltaY) ? Math.min(4000, Math.max(-4000, s.deltaY)) : undefined,
    value: typeof s.value === 'string' ? s.value.slice(0, s.type === 'attach' ? 2000000 : 2000) : undefined, // slice(0,n) — slice(n) emptied every planner type value
    direction: s.direction === 'up' ? 'up' : 'down',
    label: String(s.label || s.type).slice(0, 300),
    risky: isFinalStep(s), // approval only at the end, not per-step
    // Planner flags are not trusted for approval bypass: composeOpen
    // only for a non-final composer opener; explicit never from planner.
    composeOpen: !!s.composeOpen && !isFinalStep(s), compose: !!s.compose, finalSubmit: !!s.finalSubmit || isFinalStep(s),
    tabRole: ['work','research'].includes(s.tabRole) ? s.tabRole : undefined, explicit: false,
    customer: typeof s.customer === 'string' ? s.customer.slice(0, 200) : undefined,
    targets: Array.isArray(s.targets) ? s.targets.map(x => String(x).slice(0, 120)).slice(0, 6) : undefined,
  }));
}
export function plannerError(kind, detail = '') {
  const map = {
    'signed-out': 'Smart planning needs you signed in at lbchub.site. Open lbchub.site, sign in, then retry — meanwhile I ran this with built-in browser control.',
    'no-site-tab': 'Smart AI could not reach lbchub.site (I tried opening it in the background). Tap “Open lbchub.site to sign in”, sign in there, then ask again — meanwhile I used built-in browser control, not AI.',
    'bridge-unreachable': 'Smart AI bridge to your lbchub.site tab failed' + (detail ? ' (' + detail + ')' : '') + '. Open lbchub.site, make sure you are signed in, then ask again — meanwhile I used built-in browser control, not AI.',
    'session-expired': 'Your lbchub.site sign-in looks expired (the site tab has a session token but lbchub.site rejected it). Open lbchub.site, sign in again, then retry — meanwhile I answered with built-in browser control.',
    'not-deployed': 'Smart planner endpoint not found on lbchub.site (function may not be deployed yet). I ran this with built-in browser control instead.',
    server: `Smart planner unavailable on lbchub.site${detail ? ' (' + detail + ')' : ''}. I ran this with built-in browser control instead — retry in a bit for AI planning.`,
    network: 'Could not reach lbchub.site for smart planning (offline or blocked). I ran this with built-in browser control instead.',
    timeout: 'Smart planning timed out. I ran this with built-in browser control instead — retry for AI planning.',
    'bad-response': 'Smart planner sent an unreadable reply. I ran this with built-in browser control instead.',
  };
  return { kind, message: map[kind] || map.server };
}
// Preferred path: ask the lbchub.site tab (content-script bridge) to call the
// planner from the site context, where the Base44 session/token legitimately
// lives. The token is read transiently in that page context, sent only to
// lbchub.site, and never stored in or returned to the extension. Direct
// extension-origin fetch is the fallback (currently 401s: no session there).
export function sanitizeScreenshot(shot) {
  return typeof shot === 'string' && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(shot) && shot.length <= 2000000 ? shot : null;
}
export function sanitizeHistory(history) {
  if (!Array.isArray(history)) return [];
  return history.slice(-12).filter(h => h && ['user','assistant'].includes(h.role) && h.text)
    .map(h => ({ role: h.role, text: String(h.text).slice(0, 1000) }));
}
async function bridgePlan(text, page, opts = {}) {
  const rt = globalThis.chrome?.runtime;
  if (!rt?.sendMessage) return null;
  try {
    const r = await rt.sendMessage({ action: 'planViaSite', payload: {
      text: String(text).slice(0, 4000), page: page || null,
      history: sanitizeHistory(opts.history), localHint: opts.localHint || null,
      observation: opts.observation || null, mode: opts.mode || 'plan', screenshot: sanitizeScreenshot(opts.screenshot), profile: opts.profile || null, action: opts.action || null, mediaType: opts.mediaType || null, mediaPrompt: opts.mediaPrompt || null, requestId: opts.requestId || null, taskBrain: opts.taskBrain || null,
      ensureSiteTab: !!opts.ensureSiteTab } });
    return r && typeof r.status === 'number' && r.status > 0 ? r : { status: 0, data: r?.data || { error: 'no_site_tab' } };
  } catch { return null; }
}
export function diagDetail(data = {}) {
  const d = data.diag || {};
  const bits = [data.error, d.finalHost && 'host ' + d.finalHost,
    d.createdTab ? 'background tab opened' : '', d.tabsFound != null ? d.tabsFound + ' lbchub tab(s)' : '',
    d.attempts ? d.attempts + ' attempt(s)' : '', d.hasToken ? 'sign-in token present' : 'no sign-in token',
    d.redirectedOffSite ? 'redirected off lbchub.site (login?)' : ''].filter(Boolean);
  return bits.join(', ').slice(0, 300);
}
export async function plannerStatus(fetchFn = fetch) {
  // Empty body: auth is checked before body validation, so 401 = signed out,
  // 400 = signed in. No AI call is made either way.
  const bridged = await bridgePlan('', null, { ensureSiteTab: false });
  if (bridged?.status === 0) return 'no-site-tab';
  if (bridged) return bridged.status === 401 || bridged.status === 403
    ? (bridged.data?.hasToken ? 'session-expired' : 'signed-out') : 'ready';
  try {
    const r = await fetchFn(PLAN_URL, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(8000) });
    if (r.status === 401 || r.status === 403) return 'signed-out';
    if (r.status === 404) return 'not-deployed';
    return 'ready';
  } catch { return 'unreachable'; }
}
export async function planTask(text, page, opts = {}) {
  const fetchFn = typeof opts === 'function' ? opts : (opts.fetchFn || fetch);
  if (typeof opts === 'function') opts = {};
  const local0 = parseIntent(text);
  const bridged = fetchFn === fetch ? await bridgePlan(text, page, { ...opts, ensureSiteTab: true }) : null;
  if (bridged) {
    const d = bridged.data || {};
    if (bridged.status >= 200 && bridged.status < 300 && (d.reply || d.steps))
      return { reply: d.reply || '', question: d.question || '', done: !!d.done, caption: d.caption || '', mediaPrompt: d.mediaPrompt || '', understanding: sanitizeUnderstanding(d.understanding, opts.taskBrain), steps: sanitizeSteps(d.steps), source: 'lbc-ai', local: local0 };
    if (bridged.status === 0)
      return { reply: '', steps: local0.steps, source: 'local', local: local0,
        error: plannerError(d.error === 'no_site_tab' ? 'no-site-tab' : 'bridge-unreachable', diagDetail(d)) };
    if (bridged.status === 401 || bridged.status === 403)
      return { reply: '', steps: local0.steps, source: 'local', local: local0,
        error: plannerError(d.hasToken ? 'session-expired' : 'signed-out') };
    return { reply: '', steps: local0.steps, source: 'local', local: local0,
      error: plannerError(bridged.status === 404 ? 'not-deployed' : 'server', diagDetail(d) || ('HTTP ' + bridged.status)) };
  }
  const local = parseIntent(text);
  const fallback = error => ({ reply: '', steps: local.steps, source: 'local', local, error });
  let r;
  try {
    r = await fetchFn(PLAN_URL, {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: String(text).slice(0, 4000), page: page ? { title: page.title, url: page.url, text: String(page.text || '').slice(0, 6000), elements: (page.elements || []).slice(0, 120) } : null, history: sanitizeHistory(opts.history), localHint: opts.localHint || null, observation: opts.observation || null, mode: opts.mode || 'plan', screenshot: sanitizeScreenshot(opts.screenshot), profile: opts.profile || null, action: opts.action || null, mediaType: opts.mediaType || null, mediaPrompt: opts.mediaPrompt || null, requestId: opts.requestId || null, taskBrain: opts.taskBrain || null }),
      signal: AbortSignal.timeout(65000),
    });
  } catch (e) {
    return fallback(plannerError(e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timeout' : 'network'));
  }
  const d = await r.json().catch(() => null);
  if (r.ok && d && (d.reply || d.steps || d.question)) return { reply: d.reply || '', question: d.question || '', done: !!d.done, caption: d.caption || '', mediaPrompt: d.mediaPrompt || '', understanding: sanitizeUnderstanding(d.understanding, opts.taskBrain), steps: sanitizeSteps(d.steps), source: 'lbc-ai', local };
  if (r.status === 401 || r.status === 403) return fallback(plannerError('signed-out'));
  if (r.status === 404) return fallback(plannerError('not-deployed'));
  if (!r.ok) return fallback(plannerError('server', d?.error || ('HTTP ' + r.status)));
  return fallback(plannerError('bad-response'));
}

// Media generation via existing LBC AI API through the same bridge.
export async function generateMedia(mediaType, mediaPrompt, profile) {
  const bridged = await bridgePlan(mediaPrompt, null, { ensureSiteTab: true, action: 'media', mediaType, mediaPrompt, profile });
  if (bridged?.status >= 200 && bridged.status < 300) return bridged.data;
  return { error: bridged?.data?.error || 'media_unavailable', message: bridged?.data?.message || 'Media generation unavailable right now.' };
}
export async function mediaStatus(requestId) {
  const bridged = await bridgePlan('', null, { ensureSiteTab: true, action: 'mediaStatus', requestId });
  return bridged?.data || { error: 'media_unavailable' };
}
