import { parseTask, toUrl, RISKY } from './taskParser.js';
// LBC Browser background: open/navigate/search/read + task queue.
// Approval (confirm dialog in the tab) before submit/login/purchase/send.
// No secrets stored or sent. Only lbchub.site pages (or the popup) may command.
const ALLOWED = /^https:\/\/(www\.)?lbchub\.site\//;
let queue = [], running = false, stopFlag = false, log = [], currentTabId = null;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function saveLog() { try { await chrome.storage.local.set({ lbcTaskLog: log.slice(-60), lbcTaskRunning: running }); } catch {} }
function note(status, message) { log.push({ at: new Date().toISOString(), status, message }); saveLog(); }
async function approve(tabId, what) {
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: (w) => confirm('LBC AI wants to: ' + w + '\n\nApprove?'), args: [what] });
    return !!r?.result;
  } catch { return false; }
}
async function activeTab() { const [t] = await chrome.tabs.query({ active: true, currentWindow: true }); return t; }
async function waitLoad(tabId) {
  for (let i = 0; i < 40 && !stopFlag; i++) { try { const t = await chrome.tabs.get(tabId); if (t.status === 'complete') return t; } catch { return null; } await sleep(400); }
  return chrome.tabs.get(tabId).catch(() => null);
}
async function readTab(tabId) {
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: () => ({ title: document.title, url: location.href, text: (document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 8000) }) });
  return r?.result;
}
async function domStep(tabId, step) {
  const [r] = await chrome.scripting.executeScript({
    target: { tabId }, args: [step],
    func: (s) => {
      const norm = x => (x || '').toLowerCase().replace(/\s+/g, ' ').trim();
      const els = [...document.querySelectorAll('a,button,input,textarea,select,[role=button]')];
      const find = (q) => {
        q = norm(q); if (!q) return document.activeElement;
        return els.find(e => norm(e.innerText || e.value || e.placeholder || e.getAttribute('aria-label') || e.name || e.id).includes(q))
          || document.querySelector(`[placeholder*="${q}" i],[name*="${q}" i],[id*="${q}" i]`);
      };
      if (s.type === 'scroll') { window.scrollBy({ top: (s.direction === 'up' ? -1 : 1) * innerHeight * 0.8, behavior: 'smooth' }); return { ok: true, detail: 'Scrolled ' + s.direction }; }
      if (s.type === 'click') { const el = find(s.target); if (!el) return { ok: false, detail: 'Not found: ' + s.target }; el.scrollIntoView({ block: 'center' }); el.click(); return { ok: true, detail: 'Clicked ' + s.target }; }
      if (s.type === 'type' || s.type === 'fill') {
        const el = find(s.target) || document.querySelector('input:not([type=hidden]),textarea');
        if (!el) return { ok: false, detail: 'No field found for ' + (s.target || 'typing') };
        el.focus();
        const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')?.set;
        if (setter) setter.call(el, s.value); else el.value = s.value;
        el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
        return { ok: true, detail: 'Filled ' + (s.target || 'field') };
      }
      return { ok: false, detail: 'Unknown step ' + s.type };
    },
  });
  return r?.result || { ok: false, detail: 'No result (page may block scripting — click the LBC icon and grant page access)' };
}
async function runTask(task, originTabId) {
  const steps = task.steps?.length ? task.steps : parseTask(task.text || '');
  note('running', 'Task started: ' + (task.text || steps.map(s => s.label).join(' → ')));
  let tabId = currentTabId || originTabId;
  let result = null;
  for (const step of steps) {
    if (stopFlag) { note('stopped', 'Stopped by you.'); break; }
    const risky = step.risky || RISKY.test(step.label || '') && ['click'].includes(step.type);
    note('step', step.label || step.type);
    try {
      if (step.type === 'open' || step.type === 'search') {
        const url = step.url || toUrl(step.query);
        const tab = await chrome.tabs.create({ url }); tabId = tab.id; currentTabId = tabId;
        await waitLoad(tabId); note('done', 'Opened ' + url);
      } else if (step.type === 'read') {
        if (!tabId) tabId = (await activeTab())?.id;
        result = await readTab(tabId);
        note('done', 'Read: ' + (result?.title || result?.url || 'page'));
      } else if (step.type === 'wait') { await sleep(1500); note('done','Waited');
      } else {
        if (!tabId) tabId = (await activeTab())?.id;
        if (risky && !(await approve(originTabId || tabId, step.label))) { note('blocked', 'You did not approve: ' + step.label); break; }
        const r = await domStep(tabId, step);
        note(r.ok ? 'done' : 'blocked', r.detail);
        if (!r.ok) break;
        await sleep(900); await waitLoad(tabId);
      }
    } catch (e) { note('blocked', (step.label || step.type) + ' — ' + String(e?.message || e) + ' (tip: click LBC icon → Grant page access)'); break; }
  }
  running = false; saveLog();
  return { ok: true, log, result };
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
    const fromApp = sender.tab && ALLOWED.test(sender.tab.url || '');
    const fromPopup = !sender.tab;
    if (!fromApp && !fromPopup) return sendResponse({ ok: false, error: 'Only lbchub.site can command LBC Browser.' });
    const p = msg.payload || {};
    try {
      if (msg.action === 'ping') return sendResponse({ ok: true, version: '2.0.0', running, log });
      if (msg.action === 'openTab' || msg.action === 'navigate' || msg.action === 'search') {
        const url = toUrl(p.url || p.query);
        if (RISKY.test(p.label || '') && !(await approve(sender.tab.id, p.label))) return sendResponse({ ok: false, error: 'Not approved.' });
        const tab = msg.action === 'navigate' && currentTabId
          ? await chrome.tabs.update(currentTabId, { url, active: true }).catch(() => chrome.tabs.create({ url }))
          : await chrome.tabs.create({ url });
        currentTabId = tab.id; note('done', 'Opened ' + url);
        return sendResponse({ ok: true, tabId: tab.id, url });
      }
      if (msg.action === 'readPage') {
        const tabId = p.tabId || currentTabId || (await activeTab())?.id;
        return sendResponse({ ok: true, page: await readTab(tabId) });
      }
      if (msg.action === 'runTask') { queue.push({ text: p.text, steps: p.steps }); return sendResponse(await pump(sender.tab?.id)); }
      if (msg.action === 'stopTask') { stopFlag = true; queue = []; note('stopped', 'Stop pressed.'); return sendResponse({ ok: true, log }); }
      if (msg.action === 'taskStatus') return sendResponse({ ok: true, running, queued: queue.length, log });
      return sendResponse({ ok: false, error: 'Unknown action ' + msg.action });
    } catch (e) { return sendResponse({ ok: false, error: String(e?.message || e) }); }
  })();
  return true;
});
