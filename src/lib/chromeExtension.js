// Bridge to the LBC Browser Chrome extension (extensions/lbc-browser).
// Content script announces itself on lbchub.site; requests go via postMessage.
// No secrets ever pass here; risky steps stay approval-gated in the extension.
let seq = 0;

export function extensionVersion(doc = typeof document !== 'undefined' ? document : undefined) {
  return doc?.documentElement?.dataset?.lbcBrowserExtension || null;
}
export function extensionPresent(doc) {
  return !!extensionVersion(doc);
}

// Pure label so the status pill can never render empty.
export function extensionStatusLabel(state = {}) {
  if (state.status === 'connected') return `Extension connected ✓${state.version ? ' v' + state.version : ''} — agent can use your Chrome`;
  if (state.status === 'checking') return 'Checking for LBC Ultra extension…';
  return 'Extension not detected — install/open LBC Ultra, then refresh';
}

// Testable client: correlation by id, timeout, listener cleanup.
export function createExtensionClient({ win, doc, origin, defaultTimeoutMs = 120000 } = {}) {
  const w = win || (typeof window !== 'undefined' ? window : undefined);
  const d = doc || (typeof document !== 'undefined' ? document : undefined);
  const targetOrigin = origin || w?.location?.origin;
  function request(action, payload = {}, timeoutMs = defaultTimeoutMs) {
    return new Promise((resolve) => {
      if (!w || !extensionPresent(d)) {
        return resolve({ ok: false, error: 'Extension not detected. Install/open LBC Ultra, then refresh.' });
      }
      const id = 'lbc-' + (++seq) + '-' + Date.now();
      let done = false;
      const finish = (result) => {
        if (done) return; done = true;
        w.removeEventListener('message', h); clearTimeout(timer); resolve(result);
      };
      const h = (e) => {
        if (e.data?.source === 'lbc-browser-extension' && e.data?.type === 'LBC_EXT_RESPONSE' && e.data.id === id) {
          finish(e.data.result || { ok: false, error: 'Empty extension reply' });
        }
      };
      const timer = setTimeout(() => finish({ ok: false, error: 'Extension timed out.' }), timeoutMs);
      w.addEventListener('message', h);
      w.postMessage({ source: 'lbc-ai-app', type: 'LBC_EXT_REQUEST', id, action, payload }, targetOrigin);
    });
  }
  // Detect via dataset flag / READY announce, then verify with a ping.
  function probe({ detectTimeoutMs = 1500, pingTimeoutMs = 3000 } = {}) {
    return new Promise((resolve) => {
      if (!w) return resolve({ status: 'absent', version: null });
      let settled = false;
      const verify = async () => {
        if (settled) return; settled = true;
        w.removeEventListener('message', h); clearTimeout(timer);
        const version = extensionVersion(d);
        const pong = await request('ping', {}, pingTimeoutMs);
        if (pong?.ok) resolve({ status: 'connected', version: pong.version || version, running: !!pong.running, log: pong.log || [] });
        else resolve({ status: 'absent', version, error: pong?.error || 'Extension did not answer ping.' });
      };
      const h = (e) => {
        if (e.data?.source === 'lbc-browser-extension' && e.data?.type === 'LBC_EXT_READY') verify();
      };
      const timer = setTimeout(() => {
        if (extensionPresent(d)) verify();
        else if (!settled) { settled = true; w.removeEventListener('message', h); resolve({ status: 'absent', version: null }); }
      }, detectTimeoutMs);
      w.addEventListener('message', h);
      if (extensionPresent(d)) verify();
    });
  }
  return { request, probe, present: () => extensionPresent(d), version: () => extensionVersion(d) };
}

const defaultClient = () => createExtensionClient();
export function extensionRequest(action, payload = {}, timeoutMs = 120000) {
  return defaultClient().request(action, payload, timeoutMs);
}
export function probeExtension(opts) {
  return defaultClient().probe(opts);
}
export function onExtensionReady(cb) {
  let live = true;
  probeExtension().then((s) => { if (live) cb(s.status === 'connected', s); });
  return () => { live = false; };
}

// Decide where /browser input goes. Connected extension = real Chrome
// control; absent = clearly-labelled in-page preview fallback only.
// NEVER degrade an intent to a Google search: only an explicit
// "search/google/look up X" searches. Greetings are chat, known sites
// open directly, everything else is a task for the extension/planner.
export const KNOWN_SITES = {
  github: 'https://github.com', 'git hub': 'https://github.com',
  gmail: 'https://mail.google.com', 'google mail': 'https://mail.google.com',
  google: 'https://www.google.com', youtube: 'https://www.youtube.com',
  'you tube': 'https://www.youtube.com', facebook: 'https://www.facebook.com',
  instagram: 'https://www.instagram.com', twitter: 'https://x.com', x: 'https://x.com',
  linkedin: 'https://www.linkedin.com', whatsapp: 'https://web.whatsapp.com',
  'lbchub': 'https://lbchub.site', 'lbc hub': 'https://lbchub.site',
};
const cleanTarget = (s) => String(s).trim().toLowerCase()
  .replace(/^(the|my|your|ur)\s+/, '').replace(/\s+(website|site|page|app)$/, '').replace(/[.!?]+$/, '').trim();
export function knownSiteUrl(target = '') {
  return KNOWN_SITES[cleanTarget(target)] || null;
}
const GREETING = /^(hey+|hi+|hello|yo|hiya|good\s+(morning|afternoon|evening)|thanks?|thank\s+you|ok(ay)?|cool|nice|great|bye|how\s+are\s+you|who\s+are\s+you|what\s+can\s+you\s+do)[\s!.?]*$/i;
const TASK_LIKE = /\b(then|click|type|fill|scroll|read|summar(?:ize|ise)|submit|log ?in|sign ?in|sign ?up|connect|check|buy|purchase|pay|checkout|send|book|order|confirm|delete|wait|refresh|reload|go\s+back)\b/i;
export function dispatchBrowserInput(input = '', { connected = false, url = null } = {}) {
  const text = String(input).trim();
  if (!text) return { kind: 'none' };
  if (GREETING.test(text)) return { kind: 'chat', text };
  const search = text.match(/^(?:search(?:\s+for)?|look\s+up|google)\s+(.+)$/i);
  const open = text.match(/^(?:open|go\s+to|browse(?:\s+to)?|visit|launch)\s+(.+)$/i);
  const bareDomain = /^(?:https?:\/\/)?[\w-]+(?:\.[\w-]+)+(?:\/\S*)?$/i.test(text);
  // Resolve a direct-open target: known site name or a real domain/URL.
  // "open git hub" -> github.com, never a search for "GIT HUB".
  let openUrl = null;
  if (open && !TASK_LIKE.test(open[1])) {
    openUrl = knownSiteUrl(open[1])
      || (/^(?:https?:\/\/)?[\w-]+(?:\.[\w-]+)+(?:\/\S*)?$/i.test(open[1].trim())
        ? (/^https?:\/\//i.test(open[1].trim()) ? open[1].trim() : 'https://' + open[1].trim())
        : null);
  } else if (bareDomain) {
    openUrl = /^https?:\/\//i.test(text) ? text : 'https://' + text;
  } else if (knownSiteUrl(text)) {
    openUrl = knownSiteUrl(text);
  }
  if (!connected) {
    if (openUrl) return { kind: 'preview', url: openUrl };
    if (search) return { kind: 'preview', url };
    if (TASK_LIKE.test(text) || open) return { kind: 'needs-extension', text };
    return { kind: 'preview', url };
  }
  if (search && !TASK_LIKE.test(search[1])) {
    return { kind: 'extension', action: 'search', payload: { query: search[1].trim() } };
  }
  if (openUrl && !TASK_LIKE.test(text)) {
    return { kind: 'extension', action: 'openTab', payload: { url: openUrl } };
  }
  // Tasks, sign-in/connect/check intents, questions, plain phrases:
  // the planner/extension decides the steps — not a search fallback.
  return { kind: 'extension', action: 'runTask', payload: { text } };
}

// Plain-language summary of an extension result, derived ONLY from what
// actually happened (result/log) — never from the typed input. This is
// the fix for "Scroll down" showing a fabricated Google-search URL:
// opened URLs come from the log/result, scroll/read/click/type report
// their own outcome, and blocked/stopped steps are not called "done"
// (runTask returns ok:true even when a step was blocked or stopped).
export function extensionErrorHelp(error = '') {
  const e = String(error);
  if (/not detected|install\/open/i.test(e)) return 'Extension not detected. Install/open LBC Ultra in Chrome, then refresh this page.';
  if (/timed out/i.test(e)) return 'The extension did not answer in time. Check Chrome is open, click the LBC Ultra icon, then try again.';
  if (/not approved|did not approve|approval/i.test(e)) return 'That step needs your approval and was not approved, so nothing was submitted. Run it again and approve in Chrome if you want it done.';
  if (/grant page access|block(s|ed)? scripting|cannot access|no result|permission/i.test(e)) return 'Chrome blocked access to that page. Click the LBC Ultra icon in Chrome → Grant page access, then try again. Some pages (chrome://, the Web Store) can never be controlled.';
  if (/sign in|unauthorized|401/i.test(e)) return 'Sign in at lbchub.site first, then try again.';
  if (/only lbchub/i.test(e)) return 'For safety, only lbchub.site can command the extension.';
  return e || 'Something went wrong in Chrome. Check the step log below, then try again.';
}
export function summarizeExtensionResult(result, { action = '' } = {}) {
  const r = result || {};
  const log = Array.isArray(r.log) ? r.log : [];
  const opened = [];
  for (const l of log) {
    const m = String(l?.message || '').match(/^Opened\s+(https?:\/\/\S+)/i);
    if (m && !opened.includes(m[1])) opened.push(m[1]);
  }
  if (r.url && (action === 'openTab' || action === 'search' || action === 'navigate') && !opened.includes(r.url)) opened.push(r.url);
  const page = r.page?.text !== undefined ? r.page
    : (r.result?.text !== undefined ? r.result : null);
  if (page?.url && !opened.includes(page.url)) opened.push(page.url);
  const base = { opened, page: page ? { title: page.title || '', url: page.url || '', text: page.text || '' } : null };
  if (!r.ok) return { ...base, tone: 'error', text: extensionErrorHelp(r.error) };
  const lastBlocked = [...log].reverse().find(l => l?.status === 'blocked');
  const lastStopped = [...log].reverse().find(l => l?.status === 'stopped');
  const done = log.filter(l => l?.status === 'done');
  const lastDone = done[done.length - 1];
  if (action === 'stopTask') return { ...base, tone: 'warn', text: 'Stop sent — the task in your Chrome was halted. Nothing further will run.' };
  if (lastBlocked && (!lastDone || log.indexOf(lastBlocked) > log.indexOf(lastDone))) {
    return { ...base, tone: 'warn', text: 'Stopped at a step that needs you: ' + extensionErrorHelp(lastBlocked.message) };
  }
  if (lastStopped && (!lastDone || log.indexOf(lastStopped) > log.indexOf(lastDone))) {
    return { ...base, tone: 'warn', text: 'Stopped — ' + String(lastStopped.message || 'the task was halted in your Chrome.') };
  }
  if (page) return { ...base, tone: 'ok', text: `Read “${page.title || page.url || 'the page'}” in your Chrome — text is below.` };
  if ((action === 'openTab' || action === 'search' || action === 'navigate') && r.url) {
    return { ...base, tone: 'ok', text: (action === 'search' ? 'Searched in your Chrome: ' : 'Opened in your Chrome: ') + r.url };
  }
  if (lastDone) {
    const extra = done.length > 1 ? ` (${done.length} steps done — see log)` : '';
    return { ...base, tone: 'ok', text: 'Done in your Chrome: ' + String(lastDone.message).replace(/^Opened\s+/i, 'opened ') + extra };
  }
  if (action === 'readPage') return { ...base, tone: 'warn', text: 'The extension answered but returned no page text. Click the LBC Ultra icon → Grant page access, then Read page again.' };
  return { ...base, tone: 'ok', text: 'Done in your Chrome.' };
}

// Allowlist-sanitize planner steps before handing them to the extension
// (same step types the extension executes; risky steps stay gated there).
const PLAN_TYPES = ['open', 'search', 'click', 'type', 'fill', 'scroll', 'read', 'wait'];
const RISKY_LABEL = /\b(submit|log ?in|sign ?in|purchase|buy|pay|checkout|send|delete|book|order|confirm)\b/i;
export function sanitizePlanSteps(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 12).filter(s => s && PLAN_TYPES.includes(s.type)).map(s => ({
    type: s.type,
    url: typeof s.url === 'string' && /^https?:\/\//i.test(s.url) ? s.url.slice(0, 2000) : undefined,
    query: typeof s.query === 'string' ? s.query.slice(0, 500) : undefined,
    target: typeof s.target === 'string' ? s.target.slice(0, 300) : undefined,
    value: typeof s.value === 'string' ? s.value.slice(0, 2000) : undefined,
    direction: s.direction === 'up' ? 'up' : 'down',
    label: String(s.label || s.type).slice(0, 300),
    risky: !!s.risky || RISKY_LABEL.test(String(s.label || '') + ' ' + String(s.target || '')),
  })).filter(s => s.type !== 'open' || s.url);
}

// Same step format as the extension parser (natural language -> steps).
export function parseChromeTask(text = '') {
  const raw = String(text).trim(); if (!raw) return [];
  return raw.split(/\s*(?:,?\s+then\s+|;\s*)/i).map(s => s.trim()).filter(Boolean).map(p => ({ label: p }));
}
export const EXT_INSTALL_STEPS = [
  'One-click “Add to Chrome” from the Chrome Web Store is coming soon. If LBC Ultra is already installed, just open/enable it in Chrome.',
  'Pin LBC Ultra in Chrome’s toolbar, then refresh this page — status should say Extension connected ✓.',
  'First click/type/read on a site: click the LBC icon → Grant page access.',
  'Developers/testing only: chrome://extensions → Developer mode → Load unpacked → choose the lbc-browser folder.',
];
