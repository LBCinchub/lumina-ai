// Bridge ONLY on lbchub.site (see manifest matches). No secrets ever pass here.
(() => {
  const VERSION = '2.0.0';
  document.documentElement.dataset.lbcBrowserExtension = VERSION;
  const announce = () => window.postMessage({ source: 'lbc-browser-extension', type: 'LBC_EXT_READY', version: VERSION }, location.origin);
  announce(); setTimeout(announce, 500);
  window.addEventListener('message', async (e) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const d = e.data;
    if (!d || d.source !== 'lbc-ai-app' || d.type !== 'LBC_EXT_REQUEST' || !d.id) return;
    let result;
    try { result = await chrome.runtime.sendMessage({ action: d.action, payload: d.payload || {} }); }
    catch (err) { result = { ok: false, error: String(err?.message || err) }; }
    window.postMessage({ source: 'lbc-browser-extension', type: 'LBC_EXT_RESPONSE', id: d.id, result }, location.origin);
  });
})();
