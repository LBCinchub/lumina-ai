// Bridge ONLY on lbchub.site (see manifest matches). No secrets ever pass here.
(() => {
  const VERSION = '2.4.0';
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
  // Planner bridge: background asks this lbchub.site tab to call
  // lbcExtensionPlan from the site context. Token read transiently from
  // this origin's storage, sent only to lbchub.site, never stored/returned.
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg?.type !== 'LBC_PLAN') return;
    (async () => {
      try {
        const token = localStorage.getItem('base44_access_token') || localStorage.getItem('token') || '';
        const r = await fetch(location.origin + '/functions/lbcExtensionPlan', {
          method: 'POST', credentials: 'include',
          headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
          body: JSON.stringify({ text: String(msg.text || '').slice(0, 4000), page: msg.page || null, history: msg.history || [], localHint: msg.localHint || null, observation: msg.observation || null, mode: msg.mode || 'plan', screenshot: msg.screenshot || null, profile: msg.profile || null, action: msg.action || null, mediaType: msg.mediaType || null, mediaPrompt: msg.mediaPrompt || null, requestId: msg.requestId || null }),
        });
        const data = await r.json().catch(() => ({}));
        sendResponse({ status: r.status, data: { ...data, hasToken: !!token } });
      } catch (e) { sendResponse({ status: 0, data: { error: String(e?.message || e), hasToken: false } }); }
    })();
    return true;
  });
})();
