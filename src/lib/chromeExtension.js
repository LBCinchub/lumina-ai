// Bridge to the LBC Browser Chrome extension (extensions/lbc-browser).
// Content script announces itself on lbchub.site; requests go via postMessage.
let seq = 0;
export function extensionPresent() {
  return typeof document !== 'undefined' && !!document.documentElement.dataset.lbcBrowserExtension;
}
export function onExtensionReady(cb) {
  if (extensionPresent()) { cb(true); return () => {}; }
  const h = (e) => { if (e.data?.source === 'lbc-browser-extension' && e.data?.type === 'LBC_EXT_READY') cb(true); };
  window.addEventListener('message', h);
  const t = setTimeout(() => cb(extensionPresent()), 1200);
  return () => { window.removeEventListener('message', h); clearTimeout(t); };
}
export function extensionRequest(action, payload = {}, timeoutMs = 120000) {
  return new Promise((resolve) => {
    if (!extensionPresent()) return resolve({ ok: false, error: 'Extension not detected. Install LBC Browser (steps below), then refresh.' });
    const id = 'lbc-' + (++seq) + '-' + Date.now();
    const h = (e) => {
      if (e.data?.source === 'lbc-browser-extension' && e.data?.type === 'LBC_EXT_RESPONSE' && e.data.id === id) {
        window.removeEventListener('message', h); resolve(e.data.result || { ok: false, error: 'Empty extension reply' });
      }
    };
    window.addEventListener('message', h);
    window.postMessage({ source: 'lbc-ai-app', type: 'LBC_EXT_REQUEST', id, action, payload }, location.origin);
    setTimeout(() => { window.removeEventListener('message', h); resolve({ ok: false, error: 'Extension timed out.' }); }, timeoutMs);
  });
}
// Same step format as the extension parser (natural language -> steps).
export function parseChromeTask(text = '') {
  const raw = String(text).trim(); if (!raw) return [];
  return raw.split(/\s*(?:,?\s+then\s+|;\s*)/i).map(s => s.trim()).filter(Boolean).map(p => ({ label: p }));
}
export const EXT_INSTALL_STEPS = [
  'Download/unzip the lbc-browser extension folder (GitHub lumina-ai → extensions/lbc-browser).',
  'Chrome: open chrome://extensions → turn on Developer mode.',
  'Load unpacked → choose the lbc-browser folder.',
  'Pin LBC Browser, refresh this page — status should say Extension connected.',
  'First click/type/read: click the LBC icon → Grant page access.',
];
