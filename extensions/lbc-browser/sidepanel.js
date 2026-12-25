// LBC Ultra side panel — plain chat. Messages, one input, small voice,
// stop only while running, approval inline in the chat. No button clutter:
// actions (grant access, sign in, allow mic, approve post) appear inside
// the message that needs them, only when needed.
import { planTask, plannerStatus, routeRequest, generateMedia, mediaStatus } from './planner.js';
import { PROFILE_KEY, parseProfileCommand, mergeProfile, formatProfile, detectMediaPost } from './profile.js';
import { parseIntent, composeSteps, ACCESS_GRANT } from './taskParser.js';
import { formatSummary, localAnswer } from './summary.js';
const $ = id => document.getElementById(id);
const chat = $('chat'), taskEl = $('task'), sendBtn = $('send'), stopBtn = $('stop');
let busy = false, pendingCompose = null, pendingQuestion = null;
let visionOn = false, businessProfile = null, pendingProfileFor = null; // opt-in only: screenshot of the visible tab per request
const history = []; // last turns, sent to AI planner for context
const remember = (role, text) => { if (text) { history.push({ role, text: String(text).slice(0, 1000) }); if (history.length > 24) history.splice(0, history.length - 24); } };
const send = (action, payload = {}) => chrome.runtime.sendMessage({ action, payload });
async function loadProfile() { try { businessProfile = (await chrome.storage.local.get(PROFILE_KEY))[PROFILE_KEY] || null; } catch {} return businessProfile; }
async function saveProfile(text) { businessProfile = mergeProfile(businessProfile, text);
  try { await chrome.storage.local.set({ [PROFILE_KEY]: businessProfile }); } catch {} return businessProfile; }
const sleep = ms => new Promise(r => setTimeout(r, ms));

function add(text, cls = '') {
  if (cls !== 'me') remember('assistant', text);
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
    $('tabLine').textContent = `LBC Ultra · ${t?.title || 'current tab'}${host ? ' — ' + host : ''}${visionOn ? ' · 👁 seeing this tab' : ''}`;
    return t || null;
  } catch { return null; }
}
chrome.tabs.onActivated.addListener(refreshTabLine);
chrome.tabs.onUpdated.addListener((id, info, tab) => { if (tab?.active && (info.title || info.url)) refreshTabLine(); });

async function currentPage() {
  const t = await refreshTabLine();
  let page = null;
  for (let i = 0; i < 2; i++) {
    try { const p = (await send('readPage', { tabId: t?.id }))?.page; if (p?.text || p?.elements) { page = p; break; } } catch {}
    await sleep(600);
  }
  page = page || (t ? { title: t.title || '', url: t.url || '', text: '', elements: [] } : null);
  if (page && visionOn) {
    if (page.hasPassword) page.visionNote = 'Screenshot skipped: password field on this page.';
    else {
      try { const shot = await send('captureScreen', { tabId: t?.id });
        if (shot?.screenshot) page.screenshot = shot.screenshot;
        else if (shot?.error) page.visionNote = 'Screenshot failed: ' + shot.error;
      } catch (e) { page.visionNote = 'Screenshot failed: ' + e.message; }
    }
  }
  return page;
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
    const m = add(`✅ Ready preview — draft typed on ${siteName}, nothing posted yet:\n\n“${content}”\n\nApprove the final post?`);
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

function localHint(intent) {
  return { kind: intent.kind, steps: (intent.steps || []).map(x => ({ type: x.type, url: x.url, target: x.target, label: x.label })) };
}
function signInAction(msgEl, kind) {
  if (['no-site-tab', 'signed-out', 'session-expired'].includes(kind))
    addActions(msgEl, [['Open lbchub.site to sign in', () => send('openSiteSignIn'), true]]);
}
// Execute AI steps, then READ the result and ask AI to verify (re-screenshot
// too when vision is on). Corrective steps run once more. Final post/submit
// steps are split out for inline approval first.
async function executeAndVerify(originalText, steps, priorHistory) {
  let current = steps;
  for (let round = 0; round < 2; round++) {
    const finalIdx = current.findIndex(x => x.finalSubmit);
    if (finalIdx >= 0) {
      const before = current.slice(0, finalIdx), finalStep = { ...current[finalIdx], approved: true };
      const tab = await refreshTabLine();
      if (before.length) {
        const r = await runSteps(originalText, before, tab?.id);
        const blocked = [...(r?.log || [])].reverse().find(l => l.status === 'blocked');
        if (blocked) { add('✕ ' + blocked.message, 'warn'); return; }
      }
      const draft = before.find(x => x.compose)?.value || finalStep.label || '';
      const m = add(`✅ Ready preview — everything prepared (${before.map(x => x.label).join(' → ') || 'draft in place'}), nothing submitted yet:\n\n“${draft}”\n\nApprove the final action?`);
      addActions(m, [
        ['Approve — post it', async () => { setBusy(true);
          try { const r2 = await runSteps('Post draft', [finalStep], tab?.id);
            add(/blocked/i.test(JSON.stringify(r2?.log?.slice(-2))) ? '✕ ' + (r2?.summary || 'Could not post — draft still there.') : '✓ Posted.'); }
          catch (e) { add('✕ ' + e.message, 'warn'); } finally { setBusy(false); } }, true],
        ['Cancel', () => add('Cancelled — draft left unposted.')],
      ]);
      return;
    }
    const tab = await refreshTabLine();
    const r = await runSteps(originalText, current, tab?.id);
    const resultPage = await currentPage().catch(() => r?.result || null);
    const observation = { summary: r?.summary || '', log: (r?.log || []).slice(-8).map(l => l.status + ': ' + l.message),
      resultTitle: r?.result?.title || '', visionNote: resultPage?.visionNote || '' };
    const verify = await planTask(originalText, resultPage, { history: priorHistory, mode: 'verify',
      observation, screenshot: resultPage?.screenshot || null, profile: businessProfile });
    if (verify.source === 'lbc-ai') {
      if (verify.question && !verify.steps?.length) { pendingQuestion = { original: originalText }; add(verify.question); return; }
      if (verify.steps?.length && round === 0) { if (verify.reply) add(verify.reply); current = verify.steps; continue; }
      add((verify.done ? '✓ ' : '') + (verify.reply || r?.summary || 'Done.'));
      return;
    }
    // Verify unavailable: report honestly from the page, don't fake AI.
    if (r?.result?.text && r.result.title !== 'Note') add(formatSummary(r.result));
    add((/blocked|stopped/i.test(r?.summary || '') ? '✕ ' : '✓ ') + (r?.summary || 'Done.'));
    return;
  }
}
async function mediaPostFlow(text, media, priorHistory) {
  await loadProfile();
  if (!businessProfile?.notes && !/about .{3,}/i.test(text)) {
    pendingProfileFor = { text, media };
    add('I’ll remember your business so I stop asking every time. Tell me once: name, products, services, brand voice — e.g. “LBC Network, products: …, services: …, voice: bold and friendly”.');
    return;
  }
  const page = await currentPage();
  const plan = await planTask(text + '\nCreate a ready-to-post update. Return caption (post text) and mediaPrompt (detailed prompt for the ' + media + ') using the saved business profile. Do not ask what the business does.',
    page, { history: priorHistory, profile: businessProfile, screenshot: page?.screenshot || null });
  const caption = plan.caption || plan.reply || '';
  const mediaPrompt = plan.mediaPrompt || text;
  if (plan.source !== 'lbc-ai' || !caption) {
    add('⚠ AI planner unavailable — ' + (plan.error?.message || 'no caption returned'), 'warn'); return;
  }
  add(`🎨 Generating ${media}…\nCaption draft: “${caption}”`);
  let mediaUrl = null;
  const gen = await generateMedia(media, mediaPrompt, businessProfile);
  if (gen.mediaUrl) mediaUrl = gen.mediaUrl;
  else if (gen.requestId) {
    add('🎬 Video is rendering — I’ll keep checking here. You can keep using this tab.');
    for (let i = 0; i < 40 && !mediaUrl; i++) {
      await sleep(10000);
      const st = await mediaStatus(gen.requestId);
      if (st.mediaUrl) mediaUrl = st.mediaUrl;
      else if (/FAILED/i.test(st.status || '')) break;
    }
  }
  if (!mediaUrl) {
    add('⚠ ' + (gen.message || `${media} generation did not finish.`) + ' Drafting the post text only — you can attach media yourself before approving.', 'warn');
  }
  const site = /facebook|my page/i.test(text) || /facebook/.test(page?.url || '')
    ? { name: 'Facebook', url: 'https://www.facebook.com' } : null;
  const steps = [
    { type: 'click', target: 'Create a post', targets: ['Create a post', "What's on your mind", 'Create post', 'Write something'],
      composeOpen: true, label: 'Open the post composer' },
    ...(mediaUrl ? [{ type: 'attach', value: mediaUrl, label: `Attach generated ${media}` }] : []),
    { type: 'type', target: '', value: caption, compose: true, label: 'Type caption draft' },
    { type: 'click', target: 'Post', targets: ['Post', 'Publish', 'Share'], finalSubmit: true, risky: true, label: `Post update with ${media}` },
  ];
  if (site && !/facebook/.test(page?.url || '')) steps.unshift({ type: 'open', url: site.url, label: 'Open Facebook' });
  await executeAndVerify(text, steps, priorHistory);
}
async function run(text) {
  text = String(text || '').trim(); if (!text || busy) return;
  add(text, 'me');
  const priorHistory = [...history];
  remember('user', text);
  if (/^(stop|stop seeing|stop sharing|turn off vision)[.!]*$/i.test(text) && visionOn) {
    setVision(false); add('👁 Vision off — I can no longer see screenshots of your tab.'); return;
  }
  if (/\b(see|watch|share|look at)\b.*\b(my )?(screen|browser|tab)\b/i.test(text) && !visionOn) setVision(true);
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
  const profileCmd = parseProfileCommand(text);
  if (profileCmd?.action === 'show') { await loadProfile(); add(formatProfile(businessProfile)); return; }
  if (profileCmd?.action === 'forget') { businessProfile = null;
    try { await chrome.storage.local.remove(PROFILE_KEY); } catch {}
    add('Business profile deleted from this Chrome.'); return; }
  if (pendingProfileFor) {
    await saveProfile(text); const pending = pendingProfileFor; pendingProfileFor = null;
    add('✓ Saved — I’ll use this for every post now.'); setBusy(true);
    try { await mediaPostFlow(pending.text, pending.media, priorHistory); }
    catch (e) { add('✕ ' + e.message, 'warn'); } finally { setBusy(false); }
    return;
  }
  if (profileCmd?.action === 'save') { await saveProfile(profileCmd.text);
    add('✓ Saved.\n' + formatProfile(businessProfile)); return; }
  const mediaPost = detectMediaPost(text);
  if (mediaPost) { setBusy(true);
    try { await mediaPostFlow(text, mediaPost.media, priorHistory); }
    catch (e) { add('✕ ' + e.message, 'warn'); } finally { setBusy(false); refreshTabLine(); }
    return; }
  let textForAI = text;
  if (pendingQuestion) { textForAI = pendingQuestion.original + '\n(User answered your clarification: ' + text + ')'; pendingQuestion = null; }
  const { intent, useAI } = routeRequest(textForAI);
  if (!useAI) {
    if (intent.kind === 'chat' || intent.kind === 'clarify') { add(intent.reply); return; }
    if (intent.kind === 'access') {
      setBusy(true); const page = await currentPage(); setBusy(false);
      add('Got it — access is on ✓ I can see this tab now.');
      if (page?.text) add(formatSummary(page));
      add('Tell me what to do here — I’ll use AI planning for anything non-trivial.');
      return;
    }
    if (intent.kind === 'compose') { pendingCompose = { site: intent.site }; return draftPost(intent.content, intent.site); }
    setBusy(true);
    try {
      const tab = await refreshTabLine();
      const r = await runSteps(text, intent.steps, tab?.id);
      if (r?.result?.text && r.result.title !== 'Note') add(formatSummary(r.result));
      add((/blocked|stopped/i.test(r?.summary || '') ? '✕ ' : '✓ ') + (r?.summary || 'Done.'));
    } catch (e) { add('✕ ' + e.message, 'warn'); }
    finally { setBusy(false); refreshTabLine(); }
    return;
  }
  // Non-trivial: REAL AI first, with page + elements + screenshot (if
  // vision on) + conversation history. Local parse is only a hint/fallback.
  setBusy(true);
  try {
    const page = await currentPage();
    if (page?.visionNote) add('👁 ' + page.visionNote, 'warn');
    const plan = await planTask(textForAI, page, { history: priorHistory,
      localHint: localHint(intent), screenshot: page?.screenshot || null, profile: await loadProfile() });
    if (plan.source === 'lbc-ai') {
      if (plan.reply) add(plan.reply);
      if (plan.question && !plan.steps?.length) { pendingQuestion = { original: textForAI }; add(plan.question); return; }
      if (plan.steps?.length) { await executeAndVerify(textForAI, plan.steps, priorHistory); return; }
      if (!plan.reply && !plan.question) add(localAnswer(text, page));
      return;
    }
    // AI unavailable: say so plainly, then built-in fallback (never masked).
    const m = add('⚠ AI planner unavailable — ' + (plan.error?.message || 'unknown reason'), 'warn');
    signInAction(m, plan.error?.kind);
    if (intent.kind === 'compose') {
      pendingCompose = { site: intent.site, awaitingContent: true };
      add(`Built-in fallback: I’ll draft it on ${intent.site?.name || 'this page'} and ask before posting. What should the post say?`);
      taskEl.focus(); return;
    }
    if (intent.kind === 'converse' || !intent.steps?.length) { add(localAnswer(text, page)); return; }
    const tab = await refreshTabLine();
    const r = await runSteps(text, intent.steps, tab?.id);
    if (r?.result?.text && r.result.title !== 'Note') add(formatSummary(r.result));
    add((/blocked|stopped/i.test(r?.summary || '') ? '✕ ' : '✓ ') + (r?.summary || 'Done.') + ' (built-in control, not AI)');
  } catch (e) { add('✕ ' + e.message, 'warn'); }
  finally { setBusy(false); refreshTabLine(); }
}
function setVision(on) {
  visionOn = !!on;
  const b = $('vision'); if (b) { b.textContent = visionOn ? '👁' : '🙈'; b.setAttribute('aria-pressed', String(visionOn));
    b.title = visionOn ? 'Vision ON: screenshot of visible tab sent with each request. Tap to stop.' : 'Vision off. Tap to let LBC Ultra see this tab.'; }
  refreshTabLine();
}
sendBtn.onclick = () => { const t = taskEl.value; taskEl.value = ''; taskEl.style.height = ''; run(t); };
taskEl.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendBtn.click(); } });
taskEl.addEventListener('input', () => { taskEl.style.height = ''; taskEl.style.height = Math.min(taskEl.scrollHeight, 120) + 'px'; });
stopBtn.onclick = async () => { await send('stopTask'); pendingCompose = null; pendingQuestion = null; add('■ Stopped.', 'warn'); setBusy(false); };

$('vision').onclick = () => { setVision(!visionOn);
  add(visionOn ? '👁 Vision on — with each request I’ll screenshot the visible tab (browser tab only, not your whole computer) and send it + the page elements to LBC AI so I can see and verify. Screenshots are skipped on password pages. Tap 👁 or say “stop seeing” anytime.'
               : '👁 Vision off — no screenshots will be taken.'); };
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
      addActions(m, [['Open lbchub.site to sign in', () => send('openSiteSignIn'), true]]);
  }
})();
