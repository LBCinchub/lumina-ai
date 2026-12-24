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
import { parseIntent, RISKY } from './taskParser.js';
export const PLAN_URL = 'https://lbchub.site/functions/lbcExtensionPlan';
const TYPES = ['open', 'search', 'click', 'type', 'fill', 'scroll', 'read', 'wait', 'note'];
export function sanitizeSteps(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 20).filter(s => s && TYPES.includes(s.type)).map(s => ({
    type: s.type,
    url: typeof s.url === 'string' ? s.url.slice(0, 2000) : undefined,
    query: typeof s.query === 'string' ? s.query.slice(0, 500) : undefined,
    target: typeof s.target === 'string' ? s.target.slice(0, 300) : undefined,
    value: typeof s.value === 'string' ? s.value.slice(0, 2000) : undefined,
    direction: s.direction === 'up' ? 'up' : 'down',
    label: String(s.label || s.type).slice(0, 300),
    risky: !!s.risky || RISKY.test(String(s.label || '') + ' ' + String(s.target || '')),
  }));
}
export function plannerError(kind, detail = '') {
  const map = {
    'signed-out': 'Smart planning needs you signed in at lbchub.site. Open lbchub.site, sign in, then retry — meanwhile I ran this with built-in browser control.',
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
async function bridgePlan(text, page) {
  const rt = globalThis.chrome?.runtime;
  if (!rt?.sendMessage) return null;
  try {
    const r = await rt.sendMessage({ action: 'planViaSite', payload: { text: String(text).slice(0, 4000), page: page || null } });
    return r && typeof r.status === 'number' ? r : null;
  } catch { return null; }
}
export async function plannerStatus(fetchFn = fetch) {
  // Empty body: auth is checked before body validation, so 401 = signed out,
  // 400 = signed in. No AI call is made either way.
  const bridged = await bridgePlan('', null);
  if (bridged) return bridged.status === 401 || bridged.status === 403 ? 'signed-out' : 'ready';
  try {
    const r = await fetchFn(PLAN_URL, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(8000) });
    if (r.status === 401 || r.status === 403) return 'signed-out';
    if (r.status === 404) return 'not-deployed';
    return 'ready';
  } catch { return 'unreachable'; }
}
export async function planTask(text, page, fetchFn = fetch) {
  const local0 = parseIntent(text);
  const bridged = fetchFn === fetch ? await bridgePlan(text, page) : null;
  if (bridged) {
    const d = bridged.data || {};
    if (bridged.status >= 200 && bridged.status < 300 && (d.reply || d.steps))
      return { reply: d.reply || '', steps: sanitizeSteps(d.steps), source: 'lbc-ai', local: local0 };
    if (bridged.status === 401 || bridged.status === 403)
      return { reply: '', steps: local0.steps, source: 'local', local: local0, error: plannerError('signed-out') };
    // other bridge failures fall through to direct fetch for a second opinion
  }
  const local = parseIntent(text);
  const fallback = error => ({ reply: '', steps: local.steps, source: 'local', local, error });
  let r;
  try {
    r = await fetchFn(PLAN_URL, {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: String(text).slice(0, 4000), page: page ? { title: page.title, url: page.url, text: String(page.text || '').slice(0, 6000) } : null }),
      signal: AbortSignal.timeout(20000),
    });
  } catch (e) {
    return fallback(plannerError(e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timeout' : 'network'));
  }
  const d = await r.json().catch(() => null);
  if (r.ok && d && (d.reply || d.steps)) return { reply: d.reply || '', steps: sanitizeSteps(d.steps), source: 'lbc-ai', local };
  if (r.status === 401 || r.status === 403) return fallback(plannerError('signed-out'));
  if (r.status === 404) return fallback(plannerError('not-deployed'));
  if (!r.ok) return fallback(plannerError('server', d?.error || ('HTTP ' + r.status)));
  return fallback(plannerError('bad-response'));
}
