// LBC Ultra side panel — plain chat. Messages, one input, small voice,
// stop only while running, approval inline in the chat. No button clutter:
// actions (grant access, sign in, allow mic, approve post) appear inside
// the message that needs them, only when needed.
import { planTask, plannerStatus } from './planner.js';
import { parseIntent, composeSteps, ACCESS_GRANT } from './taskParser.js';
import { formatSummary, localAnswer } from './summary.js';
const $ = id => document.getElementById(id);
const chat = $('chat'), taskEl = $('task'), sendBtn = $('send'), stopBtn = $('stop');
let busy = false, pendingCompose = null; // {site, awaitingContent}
const send = (action, payload = {}) => chrome.runtime.sendMessage({ action, payload });
const sleep = ms => new Promise(r => setTimeout(r, ms));

function add(text, cls = '') {
  const d = document.createElement('div'); d.className = 'msg ' + cls;
  d.append(document.createTextNode(text)); chat.appendChild(d);
  d.scrollIntoView({ block: 'end' }); return d;
}
// Inline action buttons inside a chat message.
function addActions(msgEl, buttons) {
  const row = document.createElement('div'); row.className = 'actions';
  for (const [label, fn, primary] of buttons) {
    const b = document.createElement('button'); b.textContent = label;
    if (primary) b.className = 'primary';
    b.onclick = () => { row.remove(); fn(); };
    row.appendChild(b);
  }
  msgEl.appendChild(row); msgEl.scrollIntoView({ block: 'end' });
}
function setBusy(on) { busy = on; sendBtn.disabled = on; stopBtn.hidden = !on; }

async function refreshTabLine() {
  try {
    const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
    let host = ''; try { host = new URL(t.url).hostname.replace(/^www\./, ''); } catch {}
    $('tabLine').textContent = `LBC Ultra · ${t?.title || 'current tab'}${host ? ' — ' + host : ''}`;
    return t || null;
  } catch { return null; }
}
chrome.tabs.onActivated.addListener(refreshTabLine);
chrome.tabs.onUpdated.addListener((id, info, tab) => { if (tab?.active && (info.title || info.url)) refreshTabLine(); });

async function currentPage() {
  const t = await refreshTabLine();
  for (let i = 0; i < 2; i++) {
    try { const p = (await send('readPage', { tabId: t?.id }))?.page; if (p?.text) return p; } catch {}
    await sleep(600);
  }
  // Still tell the truth about where we are, even if text was unreadable.
  return t ? { title: t.title || '', url: t.url || '', text: '' } : null;
}
async function runSteps(text, steps, tabId) {
  return Promise.race([send('runTask', { text, steps, tabId }),
    new Promise((_, rej) => setTimeout(() => rej(new Error('That took too long. Press Stop, check the tab, then retry.')), 120000))]);
}

// ---- Compose flow: draft first, approval ONLY before final Post click ----
async function draftPost(content, site) {
  const tab = await refreshTabLine();
  const siteName = site?.name || 'this page';
  const steps = composeSteps(content, siteName);
  let draftSteps = steps.slice(0, 2), finalStep = { ...steps[2], approved: true };
  let host = ''; try { host = new URL(tab?.url).hostname; } catch {}
  if (site && !host.endsWith(new URL(site.url).hostname.replace(/^www\./, '')))
    draftSteps = [{ type: 'open', url: site.url, label: `Open ${siteName}` }, ...draftSteps];
  setBusy(true);
  try {
    const r = await runSteps('Draft post: ' + content, draftSteps, tab?.id);
    const blocked = [...(r?.log || [])].reverse().find(l => l.status === 'blocked');
    if (blocked && !/Draft typed/.test(r?.summary || '')) {
      add('✕ ' + blocked.message, 'warn'); pendingCompose = null; return;
    }
    const m = add(`Draft typed on ${siteName} — not posted yet:\n\n“${content}”\n\nPost it?`);
    addActions(m, [
      ['Post it', async () => {
        setBusy(true);
        try {
          const r2 = await runSteps('Post draft', [finalStep], tab?.id);
          add(/blocked/i.test(JSON.stringify(r2?.log?.slice(-2))) && !/Clicked/.test(r2?.summary || '')
            ? '✕ ' + (r2?.summary || 'Could not click Post — check the tab, the draft is still there.')
            : '✓ Posted.');
        } catch (e) { add('✕ ' + e.message, 'warn'); }
        finally { setBusy(false); pendingCompose = null; }
      }, true],
      ['Cancel', () => { pendingCompose = null; add('Cancelled — draft left unposted in the composer. Delete it there if you don’t want it.'); }],
    ]);
  } catch (e) { add('✕ ' + e.message, 'warn'); pendingCompose = null; }
  finally { setBusy(false); }
}

async function run(text) {
  text = String(text || '').trim(); if (!text || busy) return;
  add(text, 'me');
  // Waiting for post content: next message IS the draft — unless it's an
  // access grant ("i give u the access") or a cancel.
  if (pendingCompose?.awaitingContent) {
    if (/^(cancel|never ?mind|stop|forget it)[.!]*$/i.test(text)) {
      pendingCompose = null; add('Okay, cancelled — nothing drafted or posted.'); return;
    }
    if (ACCESS_GRANT.test(text)) {
      add('Got it — access is on ✓ What should the post say? Type it exactly how you want it.'); return;
    }
    const site = pendingCompose.site; pendingCompose = { site };
    return draftPost(text, site);
  }
  const intent = parseIntent(text);
  if (intent.kind === 'chat' || intent.kind === 'clarify') { add(intent.reply); return; }
  if (intent.kind === 'access') {
    setBusy(true);
    const page = await currentPage(); setBusy(false);
    add('Got it — access is on ✓ I can see this tab now.');
    if (page?.text) add(formatSummary(page));
    add('Tell me what to do here — e.g. “post for me on Facebook” and I’ll draft it, you approve before it posts.');
    return;
  }
  if (intent.kind === 'compose') {
    if (intent.needsContent) {
      pendingCompose = { site: intent.site, awaitingContent: true };
      add(`Sure — I’ll draft it on ${intent.site?.name || 'this page'} and ask before posting. What should the post say?`);
      taskEl.focus(); return;
    }
    pendingCompose = { site: intent.site };
    return draftPost(intent.content, intent.site);
  }
  setBusy(true);
  try {
    if (intent.kind === 'converse') {
      const page = await currentPage();
      const plan = await planTask(text, page);
      if (plan.reply) add(plan.reply);
      if (plan.steps?.length) {
        const tab = await refreshTabLine();
        const r = await runSteps(text, plan.steps, tab?.id);
        if (r?.result?.text && r.result.title !== 'Note') add(formatSummary(r.result));
        add('✓ ' + (r?.summary || 'Done.'));
      } else if (!plan.reply) {
        add(localAnswer(text, page));
        if (plan.error) {
          const m = add(plan.error.message, 'warn');
          if (['no-site-tab', 'signed-out', 'session-expired'].includes(plan.error.kind))
            addActions(m, [['Open lbchub.site to sign in', () => send('openTab', { url: 'https://lbchub.site' }), true]]);
        }
      }
      return;
    }
    const tab = await refreshTabLine();
    const r = await runSteps(text, intent.steps, tab?.id);
    if (r?.result?.text && r.result.title !== 'Note') add(formatSummary(r.result));
    add((/blocked|stopped/i.test(r?.summary || '') ? '✕ ' : '✓ ') + (r?.summary || 'Done.'));
  } catch (e) { add('✕ ' + e.message, 'warn'); }
  finally { setBusy(false); refreshTabLine(); }
}
sendBtn.onclick = () => { const t = taskEl.value; taskEl.value = ''; taskEl.style.height = ''; run(t); };
taskEl.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendBtn.click(); } });
taskEl.addEventListener('input', () => { taskEl.style.height = ''; taskEl.style.height = Math.min(taskEl.scrollHeight, 120) + 'px'; });
stopBtn.onclick = async () => { await send('stopTask'); pendingCompose = null; add('■ Stopped.', 'warn'); setBusy(false); };

// Voice: small button; blocked mic gets ONE inline Allow button (real
// permission prompt first, Chrome mic settings as fallback), no loop.
let rec = null, listening = false;
async function allowMic() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach(t => t.stop());
    add('🎤 Microphone allowed ✓ Tap 🎤 and speak.');
  } catch {
    add('Chrome still blocks the mic. I opened the microphone settings — allow LBC Ultra / lbchub.site there, then tap 🎤 again. Typing always works.', 'warn');
    try { await chrome.tabs.create({ url: 'chrome://settings/content/microphone' }); } catch {}
  }
}
$('voice').onclick = () => {
  if (listening) { try { rec?.stop(); } catch {} return; }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return add('Voice is not supported in this Chrome — type instead.', 'warn');
  rec = new SR(); rec.lang = 'en-CA'; rec.interimResults = false;
  rec.onstart = () => { listening = true; $('voice').textContent = '⏺'; };
  rec.onresult = e => run(e.results[0][0].transcript);
  rec.onerror = e => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      const m = add('🎤 Microphone is blocked for LBC Ultra.', 'warn');
      addActions(m, [['Allow microphone', allowMic, true]]);
    } else if (e.error === 'no-speech') add('🎤 I didn’t hear anything — tap 🎤 and speak, or type.', 'warn');
    else if (e.error !== 'aborted') add('🎤 Voice hit a problem (' + e.error + ') — type instead.', 'warn');
  };
  rec.onend = () => { listening = false; $('voice').textContent = '🎤'; };
  try { rec.start(); } catch { add('🎤 Voice could not start — type instead.', 'warn'); }
};

// Welcome: one message. Grant-access / sign-in actions inline, only if needed.
(async () => {
  await refreshTabLine();
  add('Hi, I’m LBC Ultra. I stay with you on any tab — ask me to open, check, read, click, type, or post. I ask your approval only before the final post/submit/login/purchase.');
  try {
    const ok = await chrome.permissions.contains({ origins: ['https://*/*', 'http://*/*'] });
    if (!ok) {
      const m = add('To click/type/read inside pages, I need page access once.');
      addActions(m, [['Grant page access', async () => {
        const granted = await chrome.permissions.request({ origins: ['https://*/*', 'http://*/*'] });
        add(granted ? '✓ Page access granted.' : 'No problem — I can still open sites and search.', granted ? '' : 'warn');
      }, true]]);
    }
  } catch {}
  const st = await plannerStatus().catch(() => 'unreachable');
  if (st !== 'ready') {
    const why = st === 'no-site-tab' ? 'Smart AI answers run through your signed-in lbchub.site tab — none is open right now. Browser control still works.'
      : st === 'session-expired' ? 'Your lbchub.site sign-in looks expired. Browser control still works.'
      : st === 'signed-out' ? 'Smart AI answers need you signed in at lbchub.site. Browser control still works.'
      : 'Smart AI answers are unavailable right now. Browser control still works.';
    const m = add(why, 'warn');
    if (['no-site-tab', 'signed-out', 'session-expired'].includes(st))
      addActions(m, [['Open lbchub.site to sign in', () => send('openTab', { url: 'https://lbchub.site' }), true]]);
  }
})();
