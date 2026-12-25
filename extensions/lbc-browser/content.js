// Bridge ONLY on lbchub.site (see manifest matches). No secrets ever pass here.
(() => {
  const VERSION = '2.8.0';
  // Programmatic re-injection (background fallback when a fresh background
  // tab has no content script yet) must not stack duplicate listeners.
  if (window.__lbcUltraBridge === VERSION) return;
  window.__lbcUltraBridge = VERSION;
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
  // this origin's storage (src/lib/app-params.js: base44_access_token),
  // sent only to lbchub.site, never stored/returned to the extension.
  // Diagnostics (origin/hasToken/endpoint/status only — never the token)
  // ride along so "planner unavailable" says WHY instead of guessing.
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function readToken() {
    // Fresh background tab: SPA may write/refresh the token after load.
    // Wait briefly instead of instantly declaring signed-out.
    for (let i = 0; i < 20; i++) {
      try {
        const t = localStorage.getItem('base44_access_token') || localStorage.getItem('token') || '';
        if (t) return t;
      } catch {}
      if (document.readyState === 'complete' && i >= 6) break;
      await sleep(300);
    }
    return '';
  }
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg?.type === 'LBC_PING') {
      let hasToken = false;
      try { hasToken = !!(localStorage.getItem('base44_access_token') || localStorage.getItem('token')); } catch {}
      sendResponse({ ok: true, version: VERSION, origin: location.origin, path: location.pathname, hasToken });
      return;
    }
    if (msg?.type !== 'LBC_PLAN') return;
    (async () => {
      const diag = { origin: location.origin, path: location.pathname, endpoint: '/functions/lbcExtensionPlan' };
      try {
        const token = await readToken();
        diag.hasToken = !!token;
        const body = JSON.stringify({ text: String(msg.text || '').slice(0, 4000), page: msg.page || null, history: msg.history || [], localHint: msg.localHint || null, observation: msg.observation || null, mode: msg.mode || 'plan', screenshot: msg.screenshot || null, profile: msg.profile || null, action: msg.action || null, mediaType: msg.mediaType || null, mediaPrompt: msg.mediaPrompt || null, requestId: msg.requestId || null, taskBrain: msg.taskBrain || null });
        let lastErr = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const r = await fetch(location.origin + '/functions/lbcExtensionPlan', {
              method: 'POST', credentials: 'include', redirect: 'follow',
              headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
              body, signal: AbortSignal.timeout(70000),
            });
            diag.httpStatus = r.status;
            diag.redirected = !!r.redirected;
            try { diag.finalHost = new URL(r.url).hostname; } catch {}
            const data = await r.json().catch(() => null);
            if (!data) { // HTML login/redirect page instead of function JSON
              sendResponse({ status: r.status || 502, data: { error: 'endpoint_html', hasToken: !!token, diag } });
              return;
            }
            sendResponse({ status: r.status, data: { ...data, hasToken: !!token, diag } });
            return;
          } catch (e) { lastErr = e; await sleep(800); }
        }
        sendResponse({ status: 0, data: { error: 'bridge_fetch_failed: ' + String(lastErr?.message || lastErr), hasToken: diag.hasToken, diag } });
      } catch (e) { sendResponse({ status: 0, data: { error: String(e?.message || e), hasToken: false, diag } }); }
    })();
    return true;
  });
})();
