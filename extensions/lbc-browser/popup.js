import { parseIntent } from './taskParser.js';
const $ = id => document.getElementById(id);
const taskEl = $('task'), runBtn = $('run'), stopBtn = $('stop');
let busy = false, poll = null;
const send = (action, payload = {}) => chrome.runtime.sendMessage({ action, payload });
const ICONS = { running: '▶', step: '→', done: '✓', blocked: '✕', stopped: '■', info: 'ℹ' };
function renderLog(log = [], extra) {
  const box = $('logLines'); box.textContent = '';
  const lines = extra ? [...log, { at: new Date().toISOString(), status: 'info', message: extra }] : log;
  if (!lines.length) { box.innerHTML = '<div class="empty">Ready when you are.</div>'; return; }
  for (const l of lines.slice(-20)) {
    const row = document.createElement('div'); row.className = 'logline ' + l.status;
    const t = document.createElement('time'); t.textContent = new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const ic = document.createElement('span'); ic.className = 'ic'; ic.textContent = ICONS[l.status] || '•';
    const m = document.createElement('span'); m.textContent = l.message;
    row.append(t, ic, m); box.appendChild(row);
  }
}
function setBusy(on) {
  busy = on; runBtn.disabled = on; runBtn.textContent = on ? '⏳ Working…' : '▶ Run task';
  stopBtn.hidden = !on;
  $('statusPill').textContent = on ? 'Running…' : 'Ready';
  $('statusPill').className = 'pill' + (on ? ' run' : '');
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
async function run(text) {
  text = String(text || '').trim(); if (!text || busy) return;
  const intent = parseIntent(text);
  if (intent.kind !== 'task') { renderLog([], intent.reply); return; }
  setBusy(true); renderLog([], 'Starting: ' + text);
  poll = setInterval(async () => { try { renderLog((await send('taskStatus'))?.log); } catch {} }, 600);
  try {
    const r = await Promise.race([send('runTask', { text, steps: intent.steps }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('Task timed out. Press Stop, check the tab, then retry.')), 120000))]);
    renderLog(r?.log, r?.result?.text && r.result.title !== 'Note' ? r.result.title + ' — ' + r.result.text.slice(0, 600) : undefined);
  } catch (e) { renderLog([], '✕ ' + String(e?.message || e) + ' Next step: grant page access, then retry.'); }
  finally { clearInterval(poll); setBusy(false); refreshAccess(); }
}
runBtn.onclick = () => { const t = taskEl.value; taskEl.value = ''; run(t); };
taskEl.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); runBtn.click(); } });
document.querySelectorAll('.chip').forEach(c => c.onclick = () => run(c.dataset.task));
stopBtn.onclick = async () => { const r = await send('stopTask'); renderLog(r?.log, 'Stopped. Nothing else will run.'); setBusy(false); };
$('side').onclick = async () => { const w = await chrome.windows.getCurrent(); await chrome.sidePanel.open({ windowId: w.id }); window.close(); };
$('read').onclick = async () => {
  setBusy(true);
  try { const r = await send('readPage'); renderLog([], r?.page ? r.page.title + '\n' + r.page.text.slice(0, 900) : '✕ Could not read this page. Next step: Grant page access, then retry.'); }
  catch { renderLog([], '✕ Could not read this page. Next step: Grant page access, then retry.'); }
  setBusy(false);
};
$('open').onclick = () => send('openTab', { url: 'https://lbchub.site' });
$('grant').onclick = async () => {
  const ok = await chrome.permissions.request({ origins: ['https://*/*', 'http://*/*'] });
  renderLog([], ok ? '✓ Page access granted — I can click/type/read on sites you ask about. Revoke anytime in chrome://extensions.'
                   : 'Not granted — I can still open sites and search. Tap Grant page access when ready.');
  refreshAccess();
};
refreshAccess();
send('taskStatus').then(s => renderLog(s?.log)).catch(() => {});
