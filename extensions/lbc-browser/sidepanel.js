import { planTask, plannerStatus } from './planner.js';
import { parseIntent } from './taskParser.js';
const $ = id => document.getElementById(id);
const chat = $('chat'), taskEl = $('task'), runBtn = $('run'), stopBtn = $('stop');
let busy = false, poll = null, currentTabId = null;
const send = (action, payload = {}) => chrome.runtime.sendMessage({ action, payload });
function add(text, cls = '', who = 'LBC Ultra') {
  const d = document.createElement('div'); d.className = 'msg ' + cls;
  const w = document.createElement('div'); w.className = 'who'; w.textContent = who;
  d.append(w, document.createTextNode(text)); chat.appendChild(d);
  d.scrollIntoView({ block: 'end' }); return d;
}
const ICONS = { running: '▶', step: '→', done: '✓', blocked: '✕', stopped: '■', info: 'ℹ' };
function renderLog(log = []) {
  const box = $('logLines'); box.textContent = '';
  if (!log.length) { box.innerHTML = '<div class="empty">Nothing yet — give me a task below and every step will show here.</div>'; return; }
  for (const l of log.slice(-30)) {
    const row = document.createElement('div'); row.className = 'logline ' + l.status;
    const t = document.createElement('time'); t.textContent = new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const ic = document.createElement('span'); ic.className = 'ic'; ic.textContent = ICONS[l.status] || '•';
    const m = document.createElement('span'); m.textContent = l.message;
    row.append(t, ic, m); box.appendChild(row);
  }
  box.lastChild?.scrollIntoView({ block: 'end' });
}
function setBusy(on, label) {
  busy = on; runBtn.disabled = on; runBtn.textContent = on ? '⏳ Working…' : '▶ Run task';
  stopBtn.disabled = !on; // Stop is always visible; enabled while running
  const pill = $('statusPill'); pill.textContent = label || (on ? 'Running…' : 'Ready');
  pill.className = 'pill' + (on ? ' run' : '');
}
async function refreshAccess() {
  try {
    const ok = await chrome.permissions.contains({ origins: ['https://*/*', 'http://*/*'] });
    $('accessPill').textContent = ok ? 'Page access: granted ✓' : 'Page access: not granted yet';
    $('accessPill').className = 'pill' + (ok ? '' : ' warn');
    $('grant').textContent = ok ? 'Page access granted ✓' : 'Grant page access';
    $('grant').disabled = ok;
  } catch {}
}
// Live current tab: this panel is global, so it follows the user across
// tabs. Title/URL update on tab switch, navigation, and window focus.
async function refreshCurrentTab() {
  try {
    const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
    currentTabId = t?.id ?? null;
    $('tabTitle').textContent = t?.title || '(no title)';
    $('tabUrl').textContent = t?.url || '';
    return t || null;
  } catch { $('tabTitle').textContent = 'Current tab unavailable'; $('tabUrl').textContent = ''; return null; }
}
chrome.tabs.onActivated.addListener(refreshCurrentTab);
chrome.tabs.onUpdated.addListener((tabId, info, tab) => { if (tab?.active && (info.title || info.url || info.status === 'complete')) refreshCurrentTab(); });
chrome.windows.onFocusChanged.addListener(refreshCurrentTab);
async function currentPage() { const t = await refreshCurrentTab(); try { return (await send('readPage', { tabId: t?.id }))?.page || null; } catch { return null; } }
function startPolling() {
  stopPolling();
  poll = setInterval(async () => { try { const s = await send('taskStatus'); renderLog(s?.log); } catch {} }, 600);
}
function stopPolling() { if (poll) clearInterval(poll); poll = null; }

async function run(text) {
  text = String(text || '').trim(); if (!text || busy) return;
  add(text, 'me', 'You');
  const intent = parseIntent(text);
  if (intent.kind === 'chat' || intent.kind === 'clarify') { add(intent.reply); return; }
  setBusy(true, 'Starting…'); startPolling();
  const status = add('Starting…', '', 'LBC Ultra');
  try {
    let steps = intent.steps, reply = '';
    // Deterministic control (known site open/sign-in/connect/check, explicit
    // search, click/type/read) runs locally and immediately. Only tasks the
    // local parser can't fully resolve go to the AI planner — and planner
    // failure is shown, never silently turned into a search.
    const needsPlanner = /summari|this page|here/i.test(text) && !/^(read|summari)/i.test(text);
    if (needsPlanner) {
      status.textContent = 'Planning with LBC AI…';
      const page = await currentPage();
      const plan = await planTask(text, page);
      if (plan.error) add('⚠ ' + plan.error.message + ' Next: sign in at lbchub.site or press Run again to retry.', 'warn');
      if (plan.steps?.length) steps = plan.steps;
      reply = plan.reply || '';
    }
    status.textContent = 'Doing it in your Chrome: ' + steps.map(s => s.label).join(' → ');
    const tab = await refreshCurrentTab();
    const r = await Promise.race([send('runTask', { text, steps, tabId: tab?.id }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('Task timed out after 2 minutes. Press Stop, check the tab, then retry.')), 120000))]);
    renderLog(r?.log);
    if (reply) add(reply);
    if (r?.result?.text && r.result.title !== 'Note') add('📄 ' + (r.result.title || 'Page') + '\n' + r.result.text.slice(0, 2000));
    add(r?.summary ? '✓ ' + r.summary : '✓ Done.');
  } catch (e) {
    add('✕ ' + String(e?.message || e) + ' Next step: grant page access below, or retry.', 'warn');
  } finally { stopPolling(); setBusy(false); refreshAccess(); }
}
runBtn.onclick = () => { const t = taskEl.value; taskEl.value = ''; run(t); };
taskEl.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); runBtn.click(); } });
document.querySelectorAll('.chip').forEach(c => c.onclick = () => {
  const t = c.dataset.task;
  if (t.endsWith(' ')) { taskEl.value = t; taskEl.focus(); } else run(t);
});
stopBtn.onclick = async () => { const r = await send('stopTask'); renderLog(r?.log); add('■ Stopped. Nothing else will run.', 'warn'); setBusy(false); stopPolling(); };
$('read').onclick = async () => {
  setBusy(true, 'Reading page…');
  const p = await currentPage(); setBusy(false);
  add(p ? '📄 ' + p.title + '\n' + p.url + '\n\n' + p.text.slice(0, 2000)
        : '✕ I could not read this page. Next step: click “Grant page access” below, then try again.', p ? '' : 'warn');
};
$('open').onclick = () => send('openTab', { url: 'https://lbchub.site' });
$('grant').onclick = async () => {
  const ok = await chrome.permissions.request({ origins: ['https://*/*', 'http://*/*'] });
  add(ok ? '✓ Page access granted — now I can click, type, and read on the sites you ask about. You can revoke this anytime in chrome://extensions.'
         : 'Page access not granted — I can still open sites and search, but not click/type/read inside pages. Tap “Grant page access” whenever you are ready.', ok ? '' : 'warn');
  refreshAccess();
};
$('voice').onclick = () => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return add('Voice is not supported in this Chrome — type the task instead.', 'warn');
  const rec = new SR(); rec.lang = 'en-CA'; rec.interimResults = false;
  rec.onresult = e => run(e.results[0][0].transcript);
  rec.onerror = () => add('🎤 Mic blocked — allow microphone access for LBC Ultra, or type instead.', 'warn');
  rec.start(); add('🎤 Listening… speak now.');
};
refreshCurrentTab();
add('Hi — I stay with you on any tab and control this Chrome for you. Try “open GitHub”, “sign in to Gmail”, “check my YouTube”, or tap a quick action below. I ask before anything risky, and I never need your password.');
refreshAccess();
plannerStatus().then(st => {
  const pill = $('plannerPill');
  if (st === 'ready') { pill.textContent = 'Smart planning: on ✓'; pill.className = 'pill'; }
  else if (st === 'signed-out') { pill.textContent = 'Smart planning: sign in at lbchub.site'; pill.className = 'pill warn';
    add('ℹ Smart AI planning is signed out (lbchub.site returned 401), so I am using built-in browser control — open / sign in / check / click / read still work. For AI planning: open lbchub.site in a tab, sign in there, then reopen this panel.', 'warn'); }
  else { pill.textContent = 'Smart planning: unavailable'; pill.className = 'pill warn'; }
}).catch(() => {});
send('taskStatus').then(s => { renderLog(s?.log); if (s?.running) setBusy(true, 'Running…'); }).catch(() => {});
