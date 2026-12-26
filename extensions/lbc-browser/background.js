import { parseTask, parseIntent, toUrl, RISKY, isFinalStep, normalizeSteps, collapseCustomerSearch } from './taskParser.js';
import { pickCandidate, verifyDraft, MAX_COMPOSE_ATTEMPTS } from './composer.js';
import { runMouseInPage, isMouseStep, ensureCursorInPage } from './mouse.js';
import { createTabSession, classifyOpen, stepTabRole, recordSwitch, recordProductive,
  mergeResearchNotes, formatResearchNotes, sessionSummary, clampCursor,
  TAB_SESSION_KEY, isBridgeUrl, sameSite } from './tabSession.js';
// LBC Browser background: open/navigate/search/read + task queue.
// Approval (confirm dialog in the target tab) before submit/post/login/
// purchase/send. No secrets stored, sent, or typed into password/payment
// fields. Only lbchub.site pages or this extension's own side panel may
// command it (allowlist checked on every message below).
const VERSION = '2.9.2';
const ALLOWED = /^https:\/\/(www\.)?lbchub\.site\//;
// One global side panel (no tabId): it stays open beside the user on any
// tab, and clicking the toolbar icon opens it. No duplicate popup UI.
function setupSidePanel() {
  try { chrome.sidePanel.setOptions({ path: 'sidepanel.html', enabled: true }); } catch {}
  try { chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }); } catch {}
}
chrome.runtime.onInstalled.addListener(setupSidePanel);
chrome.runtime.onStartup.addListener(setupSidePanel);
setupSidePanel();
// Persistent mouse: navigation or tab activation during a task wipes the
// in-page cursor — put it back at the last position immediately.
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (!running || info.status !== 'complete' || !tabSession) return;
  if (tabId === tabSession.work?.tabId || tabId === tabSession.research?.tabId) showCursor(tabId);
});
chrome.tabs.onActivated.addListener(({ tabId }) => {
  if (!running || !tabSession) return;
  if (tabId === tabSession.work?.tabId || tabId === tabSession.research?.tabId) showCursor(tabId);
});
let queue = [], running = false, stopFlag = false, log = [], currentTabId = null;
// Tab discipline (v2.9.2): one pinned WORK tab (invoice/estimate home),
// one RESEARCH tab (market checks), one BRIDGE tab (lbchub planner,
// background only, never activated). See tabSession.js.
let tabSession = null;
async function saveSession() { try { await chrome.storage.local.set({ [TAB_SESSION_KEY]: tabSession }); } catch {} }
async function loadSession() {
  if (tabSession) return tabSession;
  try { tabSession = (await chrome.storage.local.get(TAB_SESSION_KEY))[TAB_SESSION_KEY] || null; } catch {}
  return tabSession;
}
async function showCursor(tabId) {
  // Persistent mouse: re-inject at last relative position after
  // navigation / tab switch / every step, so it never disappears.
  if (!tabId) return;
  try { await chrome.scripting.executeScript({ target: { tabId }, func: ensureCursorInPage,
    args: [clampCursor(tabSession?.cursor || {})] }); } catch {}
}
async function activateRole(role, tabId, url = '') {
  if (!tabId) return false;
  const tab = await chrome.tabs.update(tabId, { active: true }).catch(() => null);
  if (!tab) return false;
  currentTabId = tabId;
  const loop = tabSession ? recordSwitch(tabSession, role, tabId, url || tab.url || '') : false;
  saveSession();
  await showCursor(tabId);
  return loop;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Human-paced browsing in the user's REAL Chrome: natural jittered delays,
// gradual scroll, real mouse/keyboard events, one tab per task. This is
// pacing/politeness only — NO fingerprint spoofing, NO CAPTCHA solving,
// NO evasion. CAPTCHA / rate-limit = stop and ask the user.
// Faster, still human-paced.
const humanDelay = (min = 250, max = 650) => sleep(min + Math.random() * (max - min));
async function saveLog() { try { await chrome.storage.local.set({ lbcTaskLog: log.slice(-60), lbcTaskRunning: running }); } catch {} }
function note(status, message) { log.push({ at: new Date().toISOString(), status, message }); saveLog(); }
async function approve(tabId, what) {
  let host = 'this site';
  try { host = new URL((await chrome.tabs.get(tabId)).url).hostname; } catch {}
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: (w, h) => confirm('Ready on ' + h + ' — everything is prepared.\n\nFinal action: ' + w + '\n\nOK = do it. Cancel = leave it ready, nothing submitted.'), args: [what, host] });
    return !!r?.result;
  } catch { return false; }
}
const withTimeout = (p, ms, label) => Promise.race([p, sleep(ms).then(() => { throw new Error(label + ' timed out — the page may be stuck. Try Stop, then retry.'); })]);
async function activeTab() { const [t] = await chrome.tabs.query({ active: true, currentWindow: true }); return t; }
async function waitLoad(tabId) {
  for (let i = 0; i < 80 && !stopFlag; i++) { try { const t = await chrome.tabs.get(tabId); if (t.status === 'complete') return t; } catch { return null; } await sleep(150); } // faster poll
  return chrome.tabs.get(tabId).catch(() => null);
}
async function readTab(tabId) {
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: () => {
    const controls = [...document.querySelectorAll('a,button,input,textarea,select,[role=button],[role=textbox],[role=link],[contenteditable="true"]')];
    // Customer cards/rows (LBC Auto grid) are clickable divs — without
    // them the planner cannot see/open a customer and loops on search.
    const cards = [...document.querySelectorAll('div,article,li,tr')]
      .filter(e => { const r = e.getBoundingClientRect(); const txt = (e.innerText || '').replace(/\s+/g, ' ').trim();
        return r.width > 120 && r.height > 40 && txt.length >= 12 && txt.length <= 260
          && (/(?:\d{3}[-. ]?\d{3}[-. ]?\d{4}|\b(?:19|20)\d{2}\s+[A-Za-z]|vehicle|last visit)/i.test(txt)
            || /card|customer/i.test(String(e.className || ''))); })
      .sort((a, b) => (a.getBoundingClientRect().width * a.getBoundingClientRect().height)
        - (b.getBoundingClientRect().width * b.getBoundingClientRect().height))
      .filter((e, i, arr) => !arr.slice(0, i).some(o => o.contains(e) || e.contains(o)))
      .slice(0, 40);
    const all = [...controls, ...cards];
    const els = all
      .map((e, i) => { const r = e.getBoundingClientRect(); const st = getComputedStyle(e);
        const visible = r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none' && e.getAttribute('aria-hidden') !== 'true';
        if (!visible) return null;
        e.setAttribute('data-lbc-idx', String(i)); // click/type by tagged selector later
        const text = (e.innerText || e.value || '').replace(/\s+/g, ' ').trim().slice(0, 120);
        const ariaLabel = (e.getAttribute('aria-label') || '').slice(0, 120);
        return { idx: i, selector: '[data-lbc-idx="' + i + '"]',
          label: text || ariaLabel || (e.placeholder || '') || e.name || e.id || '',
          text, ariaLabel, title: (e.title || '').slice(0, 80),
          role: e.getAttribute('role') || e.tagName.toLowerCase(), tag: e.tagName.toLowerCase(),
          type: e.type || '', placeholder: (e.placeholder || '').slice(0, 80),
          contentEditable: !!e.isContentEditable,
          inDialog: !!e.closest('[role="dialog"],[aria-modal="true"]'),
          inToolbar: !!e.closest('[role="toolbar"],header,nav'),
          inDashboard: /professional_dashboard|business/.test(location.pathname + location.hostname),
          width: Math.round(r.width), height: Math.round(r.height),
          x: Math.round((r.left + r.width / 2) / innerWidth * 1000),
          y: Math.round((r.top + r.height / 2) / innerHeight * 1000),
          disabled: !!e.disabled || e.getAttribute('aria-disabled') === 'true' }; })
      .filter(Boolean)
      // Composer-relevant + on-screen first, cap for planner payload.
      .sort((a, b) => {
        const rel = e => /create|post|mind|write|share|invoice|estimate|labor|labour|part|price|total|customer|quantity|amount|search by name/i.test(e.label + ' ' + e.ariaLabel) || e.inDialog ? 0 : 1;
        const on = e => (e.y >= 0 && e.y <= 1000 ? 0 : 1);
        return rel(a) - rel(b) || on(a) - on(b);
      })
      .slice(0, 120);
    return { title: document.title, url: location.href,
      text: (document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 6000),
      elements: els, hasPassword: !!document.querySelector('input[type=password]'),
      captcha: !!document.querySelector('iframe[src*="recaptcha" i],iframe[src*="hcaptcha" i],iframe[title*="captcha" i]') || /verify you are human|are you a robot|unusual traffic/i.test(document.body?.innerText || '') };
  } });
  return r?.result;
}
async function captureScreen(tabId) {
  // captureVisibleTab needs the activeTab grant (toolbar-icon click, lost on
  // tab switch/navigation) OR <all_urls> host access. https://*/* +
  // http://*/* optional hosts do NOT satisfy it — that was the v2.4.0
  // "Either the '<all_urls>' or 'activeTab' permission is required" failure.
  // The panel now requests <all_urls> on the eye-tap gesture; here we check
  // first and return a structured error the panel can act on (grant button),
  // and retry once for tab-activation races. Vision is NOT turned off.
  const tab = await chrome.tabs.get(tabId);
  if (!tab.active) { const e = new Error('That tab is not the visible tab — switch to it, then ask again. Vision stays on.'); e.code = 'vision-not-visible'; throw e; }
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const raw = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 55 });
      try { // downscale to <=1280 wide so the planner payload stays small
        const bmp = await createImageBitmap(await (await fetch(raw)).blob());
        const scale = Math.min(1, 1280 / bmp.width);
        if (scale >= 1 && raw.length <= 1500000) return raw;
        const canvas = new OffscreenCanvas(Math.round(bmp.width * scale), Math.round(bmp.height * scale));
        canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
        const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.6 });
        const buf = new Uint8Array(await blob.arrayBuffer());
        let bin = ''; for (let i = 0; i < buf.length; i += 32768) bin += String.fromCharCode(...buf.subarray(i, i + 32768));
        const out = 'data:image/jpeg;base64,' + btoa(bin);
        return out.length <= 2000000 ? out : null;
      } catch { return raw.length <= 2000000 ? raw : null; }
    } catch (e) {
      lastErr = e;
      if (/permission|activeTab|all_urls/i.test(String(e?.message || e))) {
        let granted = false;
        try { granted = await chrome.permissions.contains({ origins: ['<all_urls>'] }); } catch {}
        const err = new Error(granted
          ? 'Screenshot blocked even with access granted — click the LBC Ultra toolbar icon on this tab once (that grants activeTab), then ask again. Vision stays on.'
          : 'Screenshot needs screenshot access (<all_urls>) — tap “Allow screenshots” in the chat and approve Chrome’s prompt. Vision stays on.');
        err.code = 'vision-permission'; throw err;
      }
      await sleep(500);
    }
  }
  throw lastErr || new Error('Screenshot failed. Vision stays on.');
}
async function domStep(tabId, step) {
  const [r] = await chrome.scripting.executeScript({
    target: { tabId }, args: [step],
    func: async (s0) => {
      // Alias-proof in-page (v2.9.2): mouseClick & friends execute here
      // as clicks if they ever arrive — "Unknown step" is impossible.
      const s = { ...s0 };
      const key = String(s.type || s.action || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      s.type = { mouseclick:'click', clickmouse:'click', tap:'click', press:'click',
        mousemove:'mouseMove', move:'mouseMove', mousehover:'mouseMove', hover:'mouseMove',
        typetext:'type', entertext:'type', input:'type', write:'type',
        fillfield:'fill', setvalue:'fill', scrollwheel:'scroll', wheel:'scroll',
        customersearch:'customerSearch', findcustomer:'customerSearch',
        opencustomer:'customerSearch', searchcustomer:'customerSearch',
        filtercustomers:'customerSearch', selectcustomer:'customerSearch',
        dropdown:'select', choose:'select', pick:'select' }[key] || s.type;
      if (s.value === undefined) s.value = s.text ?? s.content;
      if (!s.target) s.target = s.element || s.field || s.name;
      const norm = x => (x || '').toLowerCase().replace(/\s+/g, ' ').trim();
      const isVis = e => { const r = e.getBoundingClientRect(); const st = getComputedStyle(e);
        return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none'
          && e.getAttribute('aria-hidden') !== 'true' && !e.disabled && e.getAttribute('aria-disabled') !== 'true'; };
      const els = [...document.querySelectorAll('a,button,input,textarea,select,[role=button],[role=textbox],[contenteditable="true"]')].filter(isVis);
      // Icon buttons have no innerText — label from every source, combined.
      const labelOf = e => norm([e.innerText, e.value, e.placeholder, e.getAttribute('aria-label'), e.title, e.name, e.id].filter(Boolean).join(' '));
      const find = (q) => {
        q = norm(q); if (!q) return document.activeElement;
        // Exact label first (final "Post" must not match "Create a post"),
        // then starts-with, then contains.
        return els.find(e => labelOf(e) === q)
          || els.find(e => labelOf(e).startsWith(q))
          || els.find(e => labelOf(e).includes(q))
          || document.querySelector(`[placeholder*="${q.replace(/["\\]/g, '\\$&')}" i],[name*="${q.replace(/["\\]/g, '\\$&')}" i],[id*="${q.replace(/["\\]/g, '\\$&')}" i]`);
      };
      const findAny = (targets) => { for (const t of targets || []) { const el = find(t); if (el) return el; } return null; };
      // Visible LBC mouse for plain click/type too (v2.9.2): the cursor
      // moves to the element and STAYS there — it used to exist only
      // during mouse steps and vanish between them.
      const showCursorAt = (x, y) => {
        let cur = document.getElementById('lbc-ultra-cursor');
        if (!cur) { cur = document.createElement('div'); cur.id = 'lbc-ultra-cursor';
          cur.setAttribute('aria-hidden', 'true');
          cur.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2 L20 12 L12.5 13.5 L15 21 L12 22.5 L9.5 15 L4 19 Z" fill="#0f766e" stroke="#fff" stroke-width="1.6"/></svg>'
            + '<span style="background:#0f766e;color:#fff;font:600 10px system-ui;padding:1px 6px;border-radius:8px;margin-left:14px;vertical-align:top">LBC</span>';
          cur.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transition:transform 180ms ease;filter:drop-shadow(0 2px 4px rgba(0,0,0,.35))';
          document.documentElement.appendChild(cur); }
        window.__lbcCursorPos = { x, y };
        cur.style.transform = 'translate(' + x + 'px,' + y + 'px)';
        cur.style.opacity = '1'; cur.style.visibility = 'visible'; cur.style.display = 'block';
        return { x: Math.round(x / innerWidth * 1000), y: Math.round(y / innerHeight * 1000) };
      };
      // VISIBLE movement (v2.9.2): glide from the last position along a
      // slight arc over ~500ms before acting — in the live video the
      // cursor sat parked while steps failed around it.
      const moveCursorTo = async (x, y) => {
        const from = window.__lbcCursorPos || { x: innerWidth / 2, y: innerHeight / 2 };
        showCursorAt(from.x, from.y);
        const dist = Math.hypot(x - from.x, y - from.y);
        const steps = Math.max(12, Math.min(32, Math.round(dist / 24)));
        const total = Math.min(900, Math.max(320, 320 + dist * 0.45));
        for (let i = 1; i <= steps; i++) {
          const t0 = i / steps, t = t0 * t0 * (3 - 2 * t0);
          showCursorAt(from.x + (x - from.x) * t,
            from.y + (y - from.y) * t - Math.sin(t * Math.PI) * Math.min(40, dist * 0.08));
          await new Promise(r => setTimeout(r, total / steps));
        }
        return showCursorAt(x, y);
      };

      if (s.type === 'mouseMove') { // hover/move never clicks
        const el = find(s.target) || (Number.isFinite(s.x) ? document.elementFromPoint(s.x / 1000 * innerWidth, s.y / 1000 * innerHeight) : null);
        if (!el) return { ok: false, detail: 'Hover target not found: ' + (s.target || '') };
        const r = el.getBoundingClientRect();
        const cursor = await moveCursorTo(r.left + r.width / 2, r.top + r.height / 2);
        el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, view: window }));
        return { ok: true, cursor, detail: 'LBC cursor hovering “' + (s.target || 'target') + '”' };
      }
      if (s.type === 'customerSearch') {
        // Deterministic customer lookup (v2.9.2, live-video fix): type
        // into the ACTUAL customer filter — "Search By Name, Phone,
        // Email, Or Vehicle..." — NOT the global "Search Everything"
        // box the planner kept opening. Then click the matching card
        // (never its edit/delete icons) and verify we left the list /
        // a profile opened.
        const query = String(s.value || s.query || s.customer || s.target || '').trim();
        if (!query) return { ok: false, detail: 'Customer search needs a name or phone number — what is it?' };
        const inputs = [...document.querySelectorAll('input,textarea,[role=textbox],[contenteditable="true"]')].filter(isVis);
        const metaOf = e => norm([e.placeholder, e.getAttribute('aria-label'), e.name, e.id, e.title].filter(Boolean).join(' '));
        const input = inputs.find(e => /search by name|name, phone|phone, email|search.*(customer|name|phone)/.test(metaOf(e)))
          || inputs.find(e => /search|filter/.test(metaOf(e)) && !/everything|global/.test(metaOf(e)))
          || inputs.find(e => e.type === 'search' && !/everything|global/.test(metaOf(e)));
        if (!input) return { ok: false, detail: 'No customer search/filter box on this page — open Customers first, then I will filter by “' + query + '”.' };
        input.scrollIntoView({ block: 'center', behavior: 'smooth' });
        await new Promise(r => setTimeout(r, 250));
        const ir = input.getBoundingClientRect();
        await moveCursorTo(ir.left + ir.width / 2, ir.top + ir.height / 2);
        input.focus(); input.click();
        const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')?.set;
        if (input.isContentEditable) input.innerText = '';
        else if (setter) setter.call(input, ''); else if ('value' in input) input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        // Type like a person so React/filter handlers fire per keystroke.
        for (const ch of query) {
          const cur = ('value' in input ? input.value : input.innerText) || '';
          if (input.isContentEditable) input.innerText = cur + ch;
          else if (setter) setter.call(input, cur + ch); else if ('value' in input) input.value = cur + ch;
          input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ch }));
          input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: ch }));
          await new Promise(r => setTimeout(r, 45));
        }
        input.dispatchEvent(new Event('change', { bubbles: true }));
        const digits = query.replace(/\D/g, '');
        const tokens = norm(query).split(' ').filter(w => w.length >= 2);
        const matches = txt => {
          const t = norm(txt), d = t.replace(/\D/g, '');
          return (digits.length >= 7 && d.includes(digits.slice(-10)))
            || (tokens.length > 0 && tokens.every(w => t.includes(w)));
        };
        const findCards = () => [...document.querySelectorAll('div,article,li,tr,a,[role=button]')]
          .filter(e => { const r = e.getBoundingClientRect(); const txt = e.innerText || '';
            return r.width > 100 && r.height > 36 && txt.length >= 8 && txt.length <= 420
              && matches(txt) && isVis(e) && !e.contains(input) && e !== input
              && !/^(edit|delete|remove)$/i.test(norm(txt)); })
          .sort((a, b) => (a.getBoundingClientRect().width * a.getBoundingClientRect().height)
            - (b.getBoundingClientRect().width * b.getBoundingClientRect().height))
          .filter((e, i, arr) => !arr.slice(0, i).some(o => o.contains(e) || e.contains(o)));
        let card = null, ambiguous = null;
        for (let i = 0; i < 14 && !card; i++) { // filtered list updates async
          await new Promise(r => setTimeout(r, 300));
          const cards = findCards();
          // Exact name/phone card first; two distinct matches = ask,
          // never guess which Tarek.
          const exact = cards.filter(e => norm(e.innerText || '').startsWith(norm(query))
            || (digits.length >= 7 && (e.innerText || '').replace(/\D/g, '').includes(digits.slice(-10))));
          const pool = exact.length ? exact : cards;
          const distinct = [...new Map(pool.map(e => [(e.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120), e])).values()];
          if (distinct.length > 1 && i >= 4) { ambiguous = distinct; break; }
          card = distinct[0] || null;
        }
        if (ambiguous) return { ok: false,
          detail: 'More than one customer matches “' + query + '”: '
            + ambiguous.map(e => (e.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 80)).join(' | ')
            + ' — tell me the exact phone/vehicle and I will open the right one.' };
        if (!card) return { ok: false, cursor: showCursorAt(ir.left + ir.width / 2, ir.top + ir.height / 2),
          detail: 'Filtered Customers by “' + query + '” but no matching customer card appeared — check the spelling/phone, or tell me the exact name on the card.' };
        const beforeUrl = location.href;
        const cardText = (card.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 160);
        card.scrollIntoView({ block: 'center', behavior: 'smooth' });
        await new Promise(r => setTimeout(r, 300));
        const cr = card.getBoundingClientRect();
        // Click the card body (name area), not edit/delete icons at edges.
        const cx = cr.left + Math.min(cr.width * 0.35, cr.width - 30), cy = cr.top + cr.height / 2;
        const cursor = await moveCursorTo(cx, cy);
        let target = document.elementFromPoint(cx, cy)?.closest('a,button,[role=button]') || card;
        // Edit/delete guard: never click an icon action inside the card.
        const tMeta = norm([target.innerText, target.getAttribute?.('aria-label'), target.title].filter(Boolean).join(' '));
        if (target !== card && (/edit|delete|remove|trash/.test(tMeta) || (target.getBoundingClientRect().width < 44 && target.tagName === 'BUTTON')))
          target = card;
        for (const t of ['mouseover', 'mousemove', 'mousedown', 'mouseup'])
          target.dispatchEvent(new MouseEvent(t, { bubbles: true, clientX: cx, clientY: cy, view: window }));
        target.click();
        await new Promise(r => setTimeout(r, 900));
        const pageNow = norm(document.body?.innerText || '');
        const opened = location.href !== beforeUrl
          || !!document.querySelector('[role="dialog"],[aria-modal="true"]')
          || (/new estimate|create estimate|add vehicle|vehicles/.test(pageNow) && matches(pageNow));
        if (!opened) return { ok: false, cursor, verified: false,
          detail: 'Filtered Customers by “' + query + '” and clicked the matching card (' + cardText
            + ') but the profile did not open — I stopped instead of claiming it opened.' };
        return { ok: true, cursor, verified: true,
          detail: 'Filtered Customers by “' + query + '” and opened the matching customer: ' + cardText };
      }
      if (s.type === 'select') {
        let el = null;
        if (s.selector) { try { el = document.querySelector(s.selector); } catch {} }
        if (!el) el = find(s.target);
        if (!el) return { ok: false, detail: 'Dropdown not found: ' + (s.target || '') };
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        const r = el.getBoundingClientRect();
        const cursor = await moveCursorTo(r.left + r.width / 2, r.top + r.height / 2);
        const want = norm(s.value || '');
        if (el.tagName === 'SELECT') {
          const opt = [...el.options].find(o => norm(o.text) === want || norm(o.value) === want)
            || [...el.options].find(o => norm(o.text).includes(want));
          if (!opt) return { ok: false, cursor, detail: 'Option “' + s.value + '” not in ' + (s.target || 'dropdown') };
          el.value = opt.value;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          return { ok: true, cursor, verified: el.value === opt.value, detail: 'Selected “' + opt.text.trim() + '”' };
        }
        el.click();
        await new Promise(r2 => setTimeout(r2, 400));
        const optEl = [...document.querySelectorAll('[role=option],li,button,a,div')]
          .filter(e => isVis(e) && norm(e.innerText || '') === want)
          .sort((a, b) => a.innerText.length - b.innerText.length)[0];
        if (!optEl) return { ok: false, cursor, detail: 'Opened ' + (s.target || 'dropdown') + ' but option “' + s.value + '” did not appear.' };
        optEl.click();
        return { ok: true, cursor, detail: 'Selected “' + s.value + '”' };
      }
      if (s.type === 'scroll') { const total = (s.direction === 'up' ? -1 : 1) * innerHeight * 0.8;
        for (let i = 1; i <= 4; i++) setTimeout(() => window.scrollBy({ top: total / 4, behavior: 'smooth' }), i * 180);
        return { ok: true, detail: 'Scrolled ' + s.direction }; }
      const riskyRe = /\b(submit|post|publish|log ?in|sign ?in|purchase|buy|pay|checkout|send|delete|book|order|confirm)\b/i;
      if (s.type === 'click') {
        let el = null;
        if (s.selector) { try { el = document.querySelector(s.selector); } catch {} }
        if (!el && Number.isFinite(s.x) && Number.isFinite(s.y))
          el = document.elementFromPoint(s.x / 1000 * innerWidth, s.y / 1000 * innerHeight)?.closest('a,button,input,textarea,select,[role=button],[role=textbox],[contenteditable="true"]')
            || document.elementFromPoint(s.x / 1000 * innerWidth, s.y / 1000 * innerHeight);
        if (!el) el = findAny(s.targets?.length ? s.targets : [s.target]);
        if (!el && s.target) { // customer cards / rows are plain divs
          const q = norm(s.target);
          el = [...document.querySelectorAll('div,article,li,tr')]
            .filter(e => { const r = e.getBoundingClientRect(); const txt = norm(e.innerText || '');
              return r.width > 100 && r.height > 36 && txt.includes(q) && txt.length <= 420 && isVis(e); })
            .sort((a, b) => (a.getBoundingClientRect().width * a.getBoundingClientRect().height)
              - (b.getBoundingClientRect().width * b.getBoundingClientRect().height))[0] || null;
        }
        if (!el) return { ok: false, detail: 'Not found on this page: ' + (s.targets || [s.target]).filter(Boolean).join(' / ') + '. I stopped instead of guessing — tell me what you see, or open it yourself and say “try now”.' };
        const text = norm(el.innerText || el.value || el.getAttribute('aria-label') || '');
        // Opening a composer / typing a draft is NOT risky — approval is
        // only for the final Post/Submit click (s.finalSubmit).
        const finalRe = /\b(post|publish|share|submit|send|pay|buy|purchase|checkout|place( your)? order|confirm|book|delete|remove|save changes)\b/;
        if (!s.approved && !s.composeOpen && (s.finalSubmit || el.type === 'submit' || finalRe.test(text)))
          return { ok: false, needsApproval: true, detail: 'Ready — approval needed for final action: ' + (s.label || ('Click ' + s.target)) };
        if (el.disabled || el.getAttribute('aria-disabled') === 'true')
          return { ok: false, detail: '“' + (s.target || text) + '” is disabled — the draft may be empty or media still uploading. Nothing submitted.' };
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        await new Promise(r2 => setTimeout(r2, 250));
        const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const cursor = await moveCursorTo(cx, cy); // visible glide, then click
        for (const t of ['mouseover', 'mousemove', 'mousedown', 'mouseup'])
          el.dispatchEvent(new MouseEvent(t, { bubbles: true, clientX: cx, clientY: cy, view: window }));
        el.click(); return { ok: true, cursor, detail: 'Clicked ' + s.target };
      }
      if (s.type === 'type' || s.type === 'fill') {
        // Facebook composer is a contenteditable [role=textbox] in a dialog,
        // aria-label "Write something…" / "What's on your mind?" — not a
        // textarea. Prefer the tagged selector from the element map.
        let el = null;
        if (s.selector) { try { el = document.querySelector(s.selector); } catch {} }
        if (!el && s.compose) el = document.querySelector(
          '[role="dialog"] [contenteditable="true"],[role="dialog"] [role="textbox"],'
          + '[contenteditable="true"][aria-label*="mind" i],[role="textbox"][aria-label*="mind" i],'
          + '[contenteditable="true"][aria-label*="write" i],[role="textbox"][aria-label*="write" i],'
          + '[contenteditable="true"][aria-label*="post" i],[role="textbox"][aria-label*="post" i]');
        if (!el) el = find(s.target) || document.querySelector('textarea,[contenteditable="true"],input:not([type=hidden]):not([type=password])');
        if (!el) return { ok: false, detail: 'No text box found for ' + (s.target || 'typing') + ' — the composer may not be open yet.' };
        const meta = norm([el.type, el.name, el.id, el.placeholder, el.getAttribute('autocomplete'), el.getAttribute('aria-label')].join(' '));
        if (el.type === 'password' || /password|passcode|one[- ]?time|otp|card|cvc|cvv|secret|cc-/.test(meta))
          return { ok: false, detail: 'I will not type into password, payment, or one-time-code fields — please enter that yourself. Nothing was typed.' };
        // Typing/drafting is preparation — no approval. Secret fields above
        // are refused outright; approval comes once, at final submit.
        const value = String(s.value || '');
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        el.focus();
        await new Promise(r2 => setTimeout(r2, 200));
        const r0 = el.getBoundingClientRect();
        const cursor = await moveCursorTo(r0.left + r0.width / 2, r0.top + r0.height / 2);
        for (const t of ['mouseover', 'mousemove', 'mousedown', 'mouseup'])
          el.dispatchEvent(new MouseEvent(t, { bubbles: true, clientX: r0.left + r0.width / 2, clientY: r0.top + r0.height / 2, view: window }));
        el.click();
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const readBack = () => norm(el.innerText || el.textContent || el.value || '');
        const expected = norm(value);
        const occurrences = (a) => { if (!expected) return 0; let n = 0, i = 0;
          while ((i = a.indexOf(expected, i)) >= 0) { n++; i += expected.length; } return n; };
        // Exact-once verification. v2.5.0 stacked insertText + paste +
        // synthetic beforeinput/input(data) — Lexical (Facebook) treats
        // EACH as an insertion, so the draft landed 5x and the old
        // "includes" check still called it verified.
        const verifiedOnce = () => { const a = readBack();
          return !!a && occurrences(a) === 1 && a.length <= expected.length * 1.25 + 20; };
        if (el.isContentEditable || el.getAttribute('role') === 'textbox') {
          const clearComposer = async () => {
            el.focus();
            try { document.execCommand('selectAll', false, null); } catch {}
            try { document.execCommand('delete', false, null); } catch {}
            await wait(250);
            if (readBack()) { // last resort clear, then re-focus
              el.innerHTML = '';
              el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
              await wait(250);
            }
            el.focus();
            try { const sel = getSelection(); sel?.selectAllChildren(el); sel?.collapseToEnd(); } catch {}
            return !readBack();
          };
          // ONE insertion method per round; check after each; clear before
          // any retry so methods never stack into duplicates.
          const methods = [
            () => { try { return document.execCommand('insertText', false, value); } catch { return false; } },
            () => { try { const dt = new DataTransfer(); dt.setData('text/plain', value);
              return el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt })); } catch { return false; } },
            () => { const para = document.createElement('p'); para.textContent = value;
              el.appendChild(para);
              el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
              return true; },
          ];
          for (const method of methods) {
            await clearComposer();
            method();
            await wait(400); // Lexical applies async
            if (verifiedOnce()) break;
            // Duplicate/partial: loop clears first, then tries ONE other way.
          }
        } else {
          const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')?.set;
          if (setter) setter.call(el, value); else el.value = value;
          el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
          await wait(200);
        }
        const actual = readBack();
        if (!s.compose && expected) {
          // Estimate/invoice fields must actually hold the value (numeric
          // fields may reformat $189.99 -> 189.99) — never claim filled blind.
          const numOf = x => { const n = Number(String(x).replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? n : null; };
          const landed = actual.includes(expected)
            || (numOf(actual) !== null && numOf(expected) !== null && Math.abs(numOf(actual) - numOf(expected)) < 0.005);
          if (!landed) return { ok: false, verified: false, cursor, actual: actual.slice(0, 500),
            detail: 'Typed into ' + (s.target || 'field') + ' but it shows “' + (actual.slice(0, 60) || 'empty')
              + '”, not “' + value.slice(0, 60) + '” — I stopped instead of claiming it filled.' };
        }
        if (s.compose && !verifiedOnce())
          return { ok: false, verified: false, actual: actual.slice(0, 2000),
            detail: 'Draft is NOT exactly once in the composer (it shows: “' + (actual.slice(0, 80) || 'empty') + '”). I stopped — nothing posted.' };
        return { ok: true, verified: true, cursor, actual: actual.slice(0, 2000),
          detail: s.compose ? 'Draft typed once and verified in the composer (not posted yet)' : 'Filled ' + (s.target || 'field') };
      }
      if (s.type === 'attach') {
        const input = document.querySelector('input[type=file][accept*="image" i],input[type=file][accept*="video" i],input[type=file]');
        if (!input) return { ok: false, detail: 'No upload field found — open the composer/media picker, then tell me to attach again.' };
        return fetch(s.value).then(r => r.blob()).then(blob => {
          const ext = blob.type.includes('video') ? 'mp4' : blob.type.includes('png') ? 'png' : 'jpg';
          const file = new File([blob], 'lbc-ultra.' + ext, { type: blob.type || 'image/jpeg' });
          const dt = new DataTransfer(); dt.items.add(file); input.files = dt.files;
          input.dispatchEvent(new Event('change', { bubbles: true }));
          input.dispatchEvent(new Event('input', { bubbles: true }));
          return { ok: true, detail: 'Media attached (not posted yet)' };
        }).catch(e => ({ ok: false, detail: 'Attach failed: ' + e.message }));
      }
      return { ok: false, detail: 'Unknown step ' + s.type };
    },
  });
  return r?.result || { ok: false, detail: 'No result (page may block scripting — click the LBC icon and grant page access)' };
}
// Draft a post end-to-end: find opener (scored element map, aria-labels,
// professional_dashboard toolbar) or an already-open composer textbox,
// click by tagged selector + coordinates, attach media, type, VERIFY the
// text is in the composer. Hard cap: MAX_COMPOSE_ATTEMPTS rounds, then an
// honest stop — never the v2.4.0 retry loop. Final Post is a separate step.
async function composeDraft(tabId, step) {
  const value = String(step.value || '');
  let lastDetail = 'Composer not found.';
  for (let attempt = 1; attempt <= MAX_COMPOSE_ATTEMPTS && !stopFlag; attempt++) {
    let page = await withTimeout(readTab(tabId), 15000, 'Reading the page');
    let textbox = pickCandidate(page?.elements || [], 'textbox');
    if (!textbox) {
      const opener = pickCandidate(page?.elements || [], 'opener');
      if (!opener) {
        lastDetail = 'No “Create post” control or open composer found on this page ('
          + (page?.title || page?.url || 'unknown page') + '). If this is Facebook, open your Page / Professional dashboard, '
          + 'or click “Create post” yourself, then say “try now” — I will type the draft. Nothing posted.';
        if (attempt < MAX_COMPOSE_ATTEMPTS) { await humanDelay(800, 1500); continue; }
        break;
      }
      note('step', 'Opening composer: ' + (opener.label || opener.ariaLabel || 'Create post'));
      const clicked = await withTimeout(domStep(tabId, { type: 'click', target: opener.label || opener.ariaLabel,
        selector: opener.selector, x: opener.x, y: opener.y, composeOpen: true, label: 'Open the post composer' }),
        15000, 'Opening the composer');
      if (!clicked?.ok) { lastDetail = clicked?.detail || 'Could not open the composer.'; continue; }
      await humanDelay(900, 1700); await waitLoad(tabId);
      page = await withTimeout(readTab(tabId), 15000, 'Reading the composer');
      textbox = pickCandidate(page?.elements || [], 'textbox');
      if (!textbox) { lastDetail = 'Composer opened but no text box appeared — Facebook may still be loading. Nothing posted.'; continue; }
    }
    if (step.mediaUrl) {
      const attached = await withTimeout(domStep(tabId, { type: 'attach', value: step.mediaUrl, label: 'Attach media' }), 20000, 'Attaching media');
      note(attached?.ok ? 'done' : 'info', attached?.detail || 'Attach skipped');
      await humanDelay(800, 1500);
      page = await withTimeout(readTab(tabId), 15000, 'Reading the composer');
      textbox = pickCandidate(page?.elements || [], 'textbox') || textbox;
    }
    const typed = await withTimeout(domStep(tabId, { type: 'type', target: '', value, compose: true,
      selector: textbox.selector, x: textbox.x, y: textbox.y, label: 'Type draft' }), 15000, 'Typing the draft');
    if (typed?.ok && verifyDraft(typed.actual, value))
      return { ok: true, verified: true, detail: 'Draft typed and verified in the composer (not posted yet)' };
    lastDetail = typed?.detail || 'Draft could not be verified in the composer. Nothing posted.';
    await humanDelay(600, 1200);
  }
  return { ok: false, verified: false, detail: lastDetail + ' (tried ' + MAX_COMPOSE_ATTEMPTS + ' times, then stopped)' };
}
async function ensureSession(task, originTabId) {
  await loadSession();
  const goal = task.text || '';
  const startTabId = task.tabId || originTabId || null;
  // Same goal continuing (goal-loop rounds) keeps its tabs/notes; a new
  // goal pins the tab the user is on now as the work tab.
  if (tabSession && tabSession.goal === goal && tabSession.work?.tabId) {
    const alive = await chrome.tabs.get(tabSession.work.tabId).catch(() => null);
    if (alive) { tabSession.work.url = alive.url || tabSession.work.url; tabSession.work.title = alive.title || tabSession.work.title; return tabSession; }
  }
  let work = null;
  if (startTabId) work = await chrome.tabs.get(startTabId).catch(() => null);
  if (!work) work = await activeTab().catch(() => null);
  // Never pin the bridge tab as work when the user is elsewhere.
  tabSession = createTabSession({ goal, workTabId: work?.id || null,
    workUrl: work?.url || '', workTitle: work?.title || '' });
  if (work && isBridgeUrl(work.url)) tabSession.bridge = { tabId: work.id };
  saveSession();
  return tabSession;
}
async function runTask(task, originTabId) {
  // Panel sends its active tab; lbchub.site sends its own. Tab discipline:
  // work tab is pinned, research goes to its own tab, bridge never fronts.
  // Normalize + collapse at the executor door too (steps can arrive from
  // the site bridge / saved goal, not only planner sanitize): aliases
  // become canonical, click-search+type-name becomes customerSearch.
  const steps = collapseCustomerSearch(task.steps?.length ? task.steps : parseTask(task.text || ''))
    .map(s => ({ ...s, approved: false, composeOpen: !!(s.composeOpen && /create|write|compose|what's on your mind/i.test(s.target || s.label || '')) })); // caller-supplied approval never trusted
  note('running', 'Starting: ' + (task.text || steps.map(s => s.label).join(' → ')));
  const session = await ensureSession(task, originTabId);
  let tabId = session.work?.tabId || task.tabId || originTabId || null;
  let result = null, didResearchRead = false;
  const roleTabId = role => role === 'research' ? (session.research?.tabId || tabId) : (session.work?.tabId || tabId);
  for (const step of steps) {
    if (stopFlag) { note('stopped', 'Stopped by you.'); break; }
    const risky = isFinalStep(step); // single approval, at the end only
    note('step', step.label || step.type);
    try {
      if (step.type === 'note') { note('info', step.label); result = { title: 'Note', text: step.label }; }
      else if (step.type === 'open' || step.type === 'search') {
        const url = step.url || toUrl(step.query);
        const decision = classifyOpen(session, { ...step, url });
        await humanDelay(150, 400);
        if (decision.action === 'bridge-noop') {
          // Planner wanted LBC Ultra home mid-task: stay on the work tab.
          note('info', decision.reason);
          if (session.work?.tabId) await activateRole('work', session.work.tabId, session.work.url);
          tabId = session.work?.tabId || tabId;
          continue;
        }
        if (decision.action === 'activate-work') {
          const loop = await activateRole('work', session.work.tabId, session.work.url);
          tabId = session.work.tabId;
          note('done', 'Back on your work tab: ' + (session.work.title || session.work.url) + ' (no reload — form kept)');
          if (loop) { note('blocked', 'Tab-switching loop detected — I stopped switching and stayed on your work tab. Tell me the next step, or say “continue”.'); break; }
          continue;
        }
        const isResearch = decision.action.includes('research');
        let tab = null;
        if (decision.action === 'open-research') tab = await chrome.tabs.create({ url, active: true }).catch(() => null);
        else {
          const targetId = isResearch ? session.research?.tabId : session.work?.tabId;
          if (targetId) tab = await chrome.tabs.update(targetId, { url, active: true }).catch(() => null);
          if (!tab) tab = await chrome.tabs.create({ url, active: true });
        }
        tabId = tab.id; currentTabId = tabId;
        const loaded = await waitLoad(tabId);
        const info = { tabId, url: loaded?.url || url, title: loaded?.title || '' };
        if (isResearch) session.research = info;
        else { session.work = info; if (!isBridgeUrl(info.url)) session.established = session.established || !!step.establishWork; }
        const loop = recordSwitch(session, isResearch ? 'research' : 'work', tabId, info.url);
        saveSession();
        await showCursor(tabId);
        await humanDelay(300, 700);
        note('done', (step.type === 'search' ? 'Searched: ' : 'Opened ') + (step.label || url)
          + (isResearch ? ' (research tab — work tab untouched)' : ''));
        if (loop) { note('blocked', 'Tab-switching loop detected — I stopped switching. Your work tab is still open; say “continue” and I’ll stay on it.'); break; }
      } else if (step.type === 'read') {
        const role = stepTabRole(session, step);
        tabId = roleTabId(role);
        if (role !== session.currentRole) await activateRole(role, tabId);
        result = await withTimeout(readTab(tabId), 15000, 'Reading the page');
        if (result?.captcha) { note('blocked', 'CAPTCHA / human check on this page — I stopped. Please solve it yourself in the tab, then tell me to continue. I will not bypass it.'); break; }
        if (role === 'research' && result?.text) {
          didResearchRead = true;
          session.researchNotes = mergeResearchNotes(session.researchNotes, result.text, result.url);
          saveSession();
          const vals = formatResearchNotes(session.researchNotes);
          note('done', 'Read: ' + (result?.title || result?.url || 'page') + (vals ? ' — prices/values found: ' + vals.slice(0, 400) : ''));
        } else note('done', 'Read: ' + (result?.title || result?.url || 'page'));
        recordProductive(session);
        await showCursor(tabId);
      } else if (step.type === 'wait') { await humanDelay(700, 1300); note('done','Waited');
      } else {
        const role = stepTabRole(session, step);
        tabId = roleTabId(role);
        if (!tabId) tabId = (await activeTab())?.id;
        if (role !== session.currentRole && tabId) {
          const loop = await activateRole(role, tabId);
          if (loop) { note('blocked', 'Tab-switching loop detected — I stopped switching and stayed put. Say “continue” to resume on your work tab.'); break; }
        }
        let approved = !!step.approved; // panel already asked (final Post)
        if (risky && !approved) {
          if (!(await approve(tabId, step.label))) { note('blocked', 'Cancelled — nothing was posted/submitted: ' + step.label); break; }
          if (stopFlag) { note('stopped', 'Stopped by you.'); break; }
          approved = true;
        }
        await showCursor(tabId); // mouse visible before the action, not after
        // ONE dispatch for first try AND approval retry. ROOT BUG of the
        // live video: the retry hardcoded domStep(), so an approved
        // mouseClick landed in the DOM executor -> "Unknown step
        // mouseClick", replanned forever. Mouse steps always run the
        // visible-mouse executor, approved or not.
        const executeStep = (approvedNow) => {
          const mouseStep = { ...step, approved: approvedNow, fromX: session.cursor?.x, fromY: session.cursor?.y };
          return isMouseStep(step)
            ? withTimeout(chrome.scripting.executeScript({ target: { tabId }, func: runMouseInPage, args: [mouseStep] }).then(x => x?.[0]?.result || { ok: false, detail: 'Mouse control: no result (grant page access, then retry)' }), 30000, step.label || 'Mouse control')
            : step.type === 'composeDraft'
            ? withTimeout(composeDraft(tabId, step), 60000, step.label || 'Drafting the post')
            : withTimeout(domStep(tabId, { ...step, approved: approvedNow }), 30000, step.label || 'That step');
        };
        let r = await executeStep(approved);
        if (r.needsApproval) { // e.g. the real button is type=submit / says Post
          if (!(await approve(tabId, step.label || r.detail))) { note('blocked', 'Cancelled — nothing was posted/submitted: ' + (step.label || r.detail)); break; }
          if (stopFlag) { note('stopped', 'Stopped by you.'); break; }
          r = await executeStep(true);
        }
        if (r.cursor) { session.cursor = clampCursor(r.cursor); saveSession(); }
        note(r.ok ? 'done' : 'blocked', r.detail);
        if (!r.ok) break;
        recordProductive(session);
        if (role === 'work') session.established = true; // form/composer state now lives here
        await humanDelay(350, 850); await waitLoad(tabId);
        await showCursor(tabId); // re-inject after any navigation the click caused
      }
    } catch (e) { note('blocked', (step.label || step.type) + ' — ' + String(e?.message || e) + ' Next step: click the LBC icon → Grant page access, then retry.'); break; }
  }
  // Research done in this batch: come straight back to the exact work
  // tab (activate only, no reload) with the values carried in notes.
  if (didResearchRead && session.established && session.work?.tabId && session.currentRole === 'research' && !stopFlag) {
    await activateRole('work', session.work.tabId, session.work.url);
    tabId = session.work.tabId;
    note('done', 'Back on your work tab with the researched values — ready to put them in.');
  }
  running = false; saveLog(); saveSession();
  const last = [...log].reverse().find(l => ['done','blocked','stopped','info'].includes(l.status));
  return { ok: true, log, result, tabId, summary: last ? last.message : 'Done.',
    tabSession: sessionSummary(session), researchNotes: session.researchNotes || [] };
}
async function pump(originTabId) {
  if (running) return { ok: true, queued: queue.length, log };
  const task = queue.shift(); if (!task) return { ok: true, log };
  running = true; stopFlag = false; saveLog();
  const out = await runTask(task, originTabId);
  if (queue.length && !stopFlag) return pump(originTabId);
  return out;
}
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    const fromApp = !!(sender.tab && ALLOWED.test(sender.tab.url || ''));
    const fromPanel = sender.id === chrome.runtime.id && !sender.tab &&
      String(sender.url || '').startsWith('chrome-extension://' + chrome.runtime.id + '/sidepanel.html');
    if (!fromApp && !fromPanel) return sendResponse({ ok: false, error: 'Only lbchub.site or the LBC Ultra side panel can command LBC Browser.' });
    const p = msg.payload || {};
    try {
      if (msg.action === 'ping') return sendResponse({ ok: true, version: VERSION, running, log });
      if (msg.action === 'getTabSession') { const sess = await loadSession();
        return sendResponse({ ok: true, session: sess ? { ...sessionSummary(sess),
          workTabId: sess.work?.tabId || null, researchTabId: sess.research?.tabId || null,
          bridgeTabId: sess.bridge?.tabId || null, cursor: sess.cursor } : null }); }
      if (msg.action === 'currentTab') { const t = await activeTab(); return sendResponse({ ok: true, tab: t ? { id: t.id, title: t.title || '', url: t.url || '' } : null }); }
      if (msg.action === 'openTab' || msg.action === 'navigate' || msg.action === 'search') {
        const url = toUrl(p.url || p.query);
        if (RISKY.test(p.label || '') && !(await approve(sender.tab.id, p.label))) return sendResponse({ ok: false, error: 'Not approved.' });
        const tab = msg.action === 'navigate' && currentTabId
          ? await chrome.tabs.update(currentTabId, { url, active: true }).catch(() => chrome.tabs.create({ url }))
          : await chrome.tabs.create({ url });
        currentTabId = tab.id; note('done', 'Opened ' + url);
        return sendResponse({ ok: true, tabId: tab.id, url });
      }
      if (msg.action === 'captureScreen') {
        // Opt-in vision only (panel toggle / explicit ask). Visible tab
        // only — captureVisibleTab cannot see other apps or the desktop.
        const tabId = p.tabId || (await activeTab())?.id;
        try { return sendResponse({ ok: true, screenshot: await captureScreen(tabId) }); }
        catch (e) { return sendResponse({ ok: false, error: String(e?.message || e), code: e?.code || 'vision-failed' }); }
      }
      if (msg.action === 'readPage') {
        const tabId = p.tabId || (await activeTab())?.id;
        return sendResponse({ ok: true, page: await readTab(tabId) });
      }
      if (msg.action === 'runTask') {
        if (!p.steps?.length && p.text) { const intent = parseIntent(p.text);
          if (intent.kind !== 'task') { note('info', intent.reply); return sendResponse({ ok: true, log, summary: intent.reply, reply: intent.reply }); } }
        if (running) note('info', 'Queued — will run after the current task. Press Stop to clear.');
        queue.push({ text: p.text, steps: p.steps, tabId: p.tabId || sender.tab?.id || null }); return sendResponse(await pump(sender.tab?.id)); }
      if (msg.action === 'stopTask') { stopFlag = true; queue = []; note('stopped', 'Stop pressed.'); return sendResponse({ ok: true, log }); }
      if (msg.action === 'openSiteSignIn') {
        const tabs = await chrome.tabs.query({ url: ['https://lbchub.site/*', 'https://www.lbchub.site/*'] });
        const t = tabs[0] ? await chrome.tabs.update(tabs[0].id, { active: true })
          : await chrome.tabs.create({ url: 'https://lbchub.site', active: true });
        try { await chrome.windows.update(t.windowId, { focused: true }); } catch {}
        return sendResponse({ ok: true, tabId: t.id });
      }
      if (msg.action === 'planViaSite') {
        // Existing auth bridge only — no new connection. v2.5.0 failure:
        // no lbchub tab open -> background tab opened, then status 0
        // ("could not reach") with no reason. Causes: fresh tab's content
        // script not injected yet / extension just reloaded, SPA token
        // written after load, or the tab redirected off lbchub.site
        // (login). Now: wait + poll URL, PING, programmatically inject
        // content.js (host permission already granted for lbchub.site),
        // retry, and return diagnostics (hosts/counts only, never token).
        const diag = { tabsFound: 0, createdTab: false, attempts: 0, finalHost: '', redirectedOffSite: false };
        let tabs = await chrome.tabs.query({ url: ['https://lbchub.site/*', 'https://www.lbchub.site/*'] });
        // Bridge discipline: reuse ONE lbchub tab, in the background.
        // It is never activated — that was the "keeps going back to
        // LBC Ultra" jump during LBC Auto work.
        await loadSession();
        if (tabSession?.bridge?.tabId) {
          const known = tabs.filter(t => t.id === tabSession.bridge.tabId);
          if (known.length) tabs = known;
        }
        if (!tabs.length && p.ensureSiteTab) {
          const t = await chrome.tabs.create({ url: 'https://lbchub.site/', active: false });
          if (tabSession) { tabSession.bridge = { tabId: t.id }; saveSession(); }
          // Belt-and-braces: if focus somehow moved, give it back to work.
          if (tabSession?.work?.tabId && tabSession.currentRole === 'work')
            chrome.tabs.update(tabSession.work.tabId, { active: true }).catch(() => {});
          diag.createdTab = true;
          await waitLoad(t.id);
          // Poll: SPA/redirects settle after 'complete'.
          for (let i = 0; i < 12; i++) {
            const cur = await chrome.tabs.get(t.id).catch(() => null);
            if (!cur) break;
            try { diag.finalHost = new URL(cur.url).hostname; } catch {}
            if (cur.status === 'complete' && /lbchub\.site$/.test(diag.finalHost)) { tabs = [cur]; break; }
            if (cur.status === 'complete' && diag.finalHost && !/lbchub\.site$/.test(diag.finalHost)) {
              diag.redirectedOffSite = true; tabs = []; break;
            }
            await sleep(500);
          }
          if (!tabs.length && !diag.redirectedOffSite) {
            const cur = await chrome.tabs.get(t.id).catch(() => null);
            if (cur && /lbchub\.site/.test(cur.url || '')) tabs = [cur];
          }
        }
        diag.tabsFound = tabs.length;
        if (tabs.length && tabSession && !tabSession.bridge) { tabSession.bridge = { tabId: tabs[0].id }; saveSession(); }
        if (!tabs.length)
          return sendResponse({ status: 0, data: { error: diag.redirectedOffSite ? 'redirected_off_site' : 'no_site_tab', hasToken: false, diag } });
        const planMsg = { type: 'LBC_PLAN', text: p.text, page: p.page,
          history: p.history || [], localHint: p.localHint || null,
          observation: p.observation || null, mode: p.mode || 'plan', screenshot: p.screenshot || null, profile: p.profile || null, action: p.action || null, mediaType: p.mediaType || null, mediaPrompt: p.mediaPrompt || null, requestId: p.requestId || null, taskBrain: p.taskBrain || null };
        let best = null;
        const rank = r => !r ? -1 : (r.status >= 200 && r.status < 300) ? 4
          : (r.data?.hasToken ? 3 : r.status === 401 || r.status === 403 ? 2 : r.status > 0 ? 1 : 0);
        for (const t of tabs) {
          for (let round = 0; round < 3; round++) {
            diag.attempts++;
            try {
              const ping = await chrome.tabs.sendMessage(t.id, { type: 'LBC_PING' }).catch(() => null);
              if (!ping?.ok) {
                // No listener: inject the bridge (guarded against doubles).
                await chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['content.js'] });
                await sleep(400);
              }
              const r = await chrome.tabs.sendMessage(t.id, planMsg);
              if (r && typeof r.status === 'number') {
                r.data = { ...(r.data || {}), diag: { ...diag, ...(r.data?.diag || {}) } };
                if (r.status >= 200 && r.status < 300) return sendResponse(r);
                if (!best || rank(r) > rank(best)) best = r;
                // Retry only transient states: fetch failed (0) or a fresh
                // tab whose token had not landed yet (401 + no token).
                if (!(r.status === 0 || ((r.status === 401 || r.status === 403) && !r.data?.hasToken && diag.createdTab))) break;
              }
            } catch (e) {
              const r = { status: 0, data: { error: 'bridge_unreachable: ' + String(e?.message || e), hasToken: false, diag: { ...diag } } };
              if (!best || rank(r) > rank(best)) best = r;
              try { await chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['content.js'] }); } catch {}
            }
            await sleep(700);
          }
          if (best && rank(best) >= 3) break; // signed-in tab answered; stop
        }
        return sendResponse(best || { status: 0, data: { error: 'no_site_tab', hasToken: false, diag } });
      }
      if (msg.action === 'taskStatus')      if (msg.action === 'taskStatus') return sendResponse({ ok: true, running, queued: queue.length, log });
      return sendResponse({ ok: false, error: 'Unknown action ' + msg.action });
    } catch (e) { return sendResponse({ ok: false, error: String(e?.message || e) }); }
  })();
  return true;
});
