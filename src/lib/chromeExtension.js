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

// Decide where /browser input goes. Connected extension = real Chrome;
// absent = clearly-labelled in-page preview fallback only.
const TASK_LIKE = /\b(then|click|type|fill|scroll|read|summar(?:ize|ise)|submit|log ?in|sign ?in|buy|purchase|pay|checkout|send|book|order|confirm|delete)\b/i;
export function dispatchBrowserInput(input = '', { connected = false, url = null } = {}) {
  const text = String(input).trim();
  if (!text) return { kind: 'none' };
  if (!connected) return { kind: 'preview', url };
  if (TASK_LIKE.test(text)) return { kind: 'extension', action: 'runTask', payload: { text } };
  const search = text.match(/^(?:search(?:\s+for)?|look\s+up|google)\s+(.+)$/i);
  if (search) return { kind: 'extension', action: 'search', payload: { query: search[1].trim() } };
  const open = text.match(/^(?:open|go\s+to|browse|visit)\s+(.+)$/i);
  if (open && url) return { kind: 'extension', action: 'openTab', payload: { url } };
  if (url && /^(?:https?:\/\/)?[\w-]+(?:\.[\w-]+)+(?:\/\S*)?$/i.test(text)) {
    return { kind: 'extension', action: 'openTab', payload: { url } };
  }
  return { kind: 'extension', action: 'search', payload: { query: text } };
}

// Same step format as the extension parser (natural language -> steps).
export function parseChromeTask(text = '') {
  const raw = String(text).trim(); if (!raw) return [];
  return raw.split(/\s*(?:,?\s+then\s+|;\s*)/i).map(s => s.trim()).filter(Boolean).map(p => ({ label: p }));
}
export const EXT_INSTALL_STEPS = [
  'Install LBC Ultra — Browser Agent from the Chrome Web Store (one-click Add to Chrome), or open it if already installed.',
  'Pin LBC Ultra in Chrome’s toolbar, then refresh this page — status should say Extension connected ✓.',
  'First click/type/read on a site: click the LBC icon → Grant page access.',
  'Developers/testing only: chrome://extensions → Developer mode → Load unpacked → choose the lbc-browser folder.',
];
