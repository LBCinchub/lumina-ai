// LBC Ultra side panel — plain chat. Messages, one input, small voice,
// stop only while running, approval inline in the chat. No button clutter:
// actions (grant access, sign in, allow mic, approve post) appear inside
// the message that needs them, only when needed.
import { planTask, plannerStatus, routeRequest, generateMedia, mediaStatus } from './planner.js';
import { PROFILE_KEY, parseProfileCommand, mergeProfile, formatProfile, detectMediaPost, resolveDraftContent, fallbackCaption, isInstructionOrQuestion } from './profile.js';
import { parseIntent, composeSteps, ACCESS_GRANT } from './taskParser.js';
import { stepSignature, MAX_COMPOSE_ATTEMPTS } from './composer.js';
import { formatSummary, localAnswer } from './summary.js';
import { runGoalLoop, createGoal, goalSnapshot, resumableGoal, GOAL_KEY } from './goalLoop.js';
import { needsScreenshot, isFreshPageCache, isBridgeUrl } from './tabSession.js';
const $ = id => document.getElementById(id);
const chat = $('chat'), taskEl = $('task'), sendBtn = $('send'), stopBtn = $('stop');
let busy = false, pendingCompose = null, pendingQuestion = null;
let visionOn = false, businessProfile = null, pendingProfileFor = null;
let pendingReady = null, pendingDraft = null, visionGrantOffered = false;
let pendingGoal = null, stopRequested = false; // autonomous goal loop state (resumable) // opt-in only: screenshot of the visible tab per request
const history = []; // last turns, sent to AI planner for context
const remember = (role, text) => { if (text) { history.push({ role, text: String(text).slice(0, 1000) }); if (history.length > 24) history.splice(0, history.length - 24); } };
const send = (action, payload = {}) => chrome.runtime.sendMessage({ action, payload });
async function loadProfile() { try { businessProfile = (await chrome.storage.local.get(PROFILE_KEY))[PROFILE_KEY] || null; } catch {} return businessProfile; }
async function saveGoal(state) { pendingGoal = state && state.status !== 'done' ? state : null;
  try { if (pendingGoal) await chrome.storage.local.set({ [GOAL_KEY]: goalSnapshot(state) });
        else await chrome.storage.local.remove(GOAL_KEY); } catch {} }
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

let pageCache = null, lastShotAt = 0, lastShotUrl = '', observeCount = 0, lastObserveBlocked = false;
async function observeTab() {
  // Observe the WORK tab (or research tab while researching), never the
  // lbchub bridge tab just because it happens to be active — that was
  // the agent "going back to LBC Ultra" instead of LBC Auto.
  const active = await refreshTabLine();
  try {
    const sess = (await send('getTabSession'))?.session;
    if (sess?.workTabId && sess.established) {
      const wantId = sess.currentRole === 'research' && sess.researchTabId ? sess.researchTabId : sess.workTabId;
      if (active?.id !== wantId) {
        const t = await chrome.tabs.get(wantId).catch(() => null);
        if (t) return t;
      }
    }
    if (active && isBridgeUrl(active.url) && sess?.workTabId && sess.workTabId !== active.id) {
      const t = await chrome.tabs.get(sess.workTabId).catch(() => null);
      if (t) return t;
    }
  } catch {}
  return active;
}
async function currentPage(opts = {}) {
  const t = await observeTab();
  observeCount++;
  // Faster: reuse a fresh DOM read instead of re-scraping every round.
  if (!opts.force && isFreshPageCache(pageCache, t?.id, t?.url)) return pageCache.page;
  let page = null;
  for (let i = 0; i < 2; i++) {
    try { const p = (await send('readPage', { tabId: t?.id }))?.page; if (p?.text || p?.elements) { page = p; break; } } catch {}
    await sleep(350);
  }
  page = page || (t ? { title: t.title || '', url: t.url || '', text: '', elements: [] } : null);
  if (page) pageCache = { tabId: t?.id, url: page.url || t?.url, at: Date.now(), page };
  // DOM + elements first; screenshot only when it earns its cost
  // (blocked / sparse DOM / first look), not every round.
  const shotDecision = needsScreenshot({ visionOn, page, blocked: lastObserveBlocked,
    firstObserve: observeCount <= 1, lastShotAt, lastShotUrl });
  if (page && visionOn && page.hasPassword) page.visionNote = 'Screenshot skipped: password field on this page.';
  else if (page && shotDecision.shot) {
    try { const shot = await send('captureScreen', { tabId: t?.id });
      if (shot?.screenshot) { page.screenshot = shot.screenshot; lastShotAt = Date.now(); lastShotUrl = page.url || ''; }
      else if (shot?.error) { page.visionNote = shot.error; page.visionCode = shot.code || ''; }
    } catch (e) { page.visionNote = 'Screenshot failed: ' + e.message + ' Vision stays on.'; }
  }
  return page;
}
// captureVisibleTab needs <all_urls> (or a fresh activeTab toolbar click).
// Request it on the eye-tap user gesture — https://*/* page access alone
// does NOT satisfy Chrome, which was the v2.4.0 screenshot failure.
async function ensureVisionPermission() {
  try {
    if (await chrome.permissions.contains({ origins: ['<all_urls>'] })) return true;
    return await chrome.permissions.request({ origins: ['<all_urls>'] });
  } catch { return false; }
}
function noteVisionFailure(page) {
  if (!page?.visionNote) return;
  const m = add('👁 ' + page.visionNote, 'warn'); // vision stays ON
  if (page.visionCode === 'vision-permission' && !visionGrantOffered) {
    visionGrantOffered = true;
    addActions(m, [['Allow screenshots', async () => {
      const ok = await ensureVisionPermission();
      add(ok ? '✓ Screenshot access granted — ask again and I’ll see the tab.'
             : 'No problem — vision stays on, I’ll use the page text/elements. Tap 👁 off/on anytime to retry the grant.', ok ? '' : 'warn');
      if (ok) visionGrantOffered = false;
    }, true]]);
  }
}
async function runSteps(text, steps, tabId) {
  return Promise.race([send('runTask', { text, steps, tabId }),
    new Promise((_, rej) => setTimeout(() => rej(new Error('That took too long. Press Stop, check the tab, then retry.')), 120000))]);
}

// ---- Compose flow: draft first, approval ONLY before final Post click ----
async function draftPost(content, site, attempt = 1) {
  const tab = await refreshTabLine();
  const siteName = site?.name || 'this page';
  const steps = composeSteps(content, siteName);
  let draftSteps = [steps[0]], finalStep = { ...steps[1], approved: true };
  let host = ''; try { host = new URL(tab?.url).hostname; } catch {}
  if (site && !host.endsWith(new URL(site.url).hostname.replace(/^www\./, '')))
    draftSteps = [{ type: 'open', url: site.url, label: `Open ${siteName}` }, ...draftSteps];
  setBusy(true);
  try {
    const r = await runSteps('Draft post: ' + content, draftSteps, tab?.id);
    const blocked = [...(r?.log || [])].reverse().find(l => l.status === 'blocked');
    if (blocked && !/verified in the composer/.test(r?.summary || '')) {
      add('✕ ' + blocked.message, 'warn');
      pendingDraft = attempt < MAX_COMPOSE_ATTEMPTS ? { content, site, attempts: attempt } : null;
      if (pendingDraft) add('Open the composer yourself if needed, then say “try now” — one more try, then I stop.');
      pendingCompose = null; return;
    }
    pendingDraft = null;
    pendingReady = { content, finalStep, tabId: tab?.id };
    const m = add(`✅ Ready preview — draft typed and verified on ${siteName}, nothing posted yet:\n\n“${content}”\n\nApprove the final post? (or say “yes post it”)`);
    addActions(m, [
      ['Post it', () => approveReadyPost(), true],
      ['Cancel', () => { pendingReady = null; pendingCompose = null; add('Cancelled — draft left unposted in the composer. Delete it there if you don’t want it.'); }],
    ]);
  } catch (e) { add('✕ ' + e.message, 'warn'); pendingCompose = null; }
  finally { setBusy(false); }
}
async function approveReadyPost() {
  if (!pendingReady) return;
  const { finalStep, tabId, goal } = pendingReady; pendingReady = null; pendingCompose = null;
  setBusy(true);
  try {
    const r2 = await runSteps('Post draft', [finalStep], tabId);
    const failed = /blocked/i.test(JSON.stringify(r2?.log?.slice(-2))) && !/Clicked/.test(r2?.summary || '');
    if (failed) { add('✕ ' + (r2?.summary || 'Could not click Post — check the tab, the draft is still there.'), 'warn'); return; }
    add('✓ Final action done — checking the page to confirm the goal finished…');
    if (goal) await runGoal(goal.goal, [...history], { state: goal,
      observation: { summary: 'User approved and the final action was clicked: ' + (finalStep.label || finalStep.type) } });
    else add('✓ Posted.');
  } catch (e) { add('✕ ' + e.message, 'warn'); }
  finally { setBusy(false); refreshTabLine(); }
}
function localHint(intent) {
  return { kind: intent.kind, steps: (intent.steps || []).map(x => ({ type: x.type, url: x.url, target: x.target, label: x.label })) };
}
function signInAction(msgEl, kind) {
  if (['no-site-tab', 'signed-out', 'session-expired', 'bridge-unreachable'].includes(kind))
    addActions(msgEl, [['Open lbchub.site to sign in', () => send('openSiteSignIn'), true]]);
}
// Autonomous goal loop: ONE goal -> plan, execute, observe (DOM +
// screenshot when vision on), replan, keep going until done / ready for the
// single final approval / blocked on essential info. Progress in chat, no
// asking at every step, Stop + resume, round/step/time safety budgets.
async function runGoal(goalText, priorHistory, opts = {}) {
  stopRequested = false;
  await loadProfile();
  const state = opts.state || createGoal(goalText);
  if (opts.answer) state.answer = opts.answer;
  const result = await runGoalLoop(goalText, {
    state, initialSteps: opts.initialSteps || null, observation: opts.observation || null,
    shouldStop: () => stopRequested,
    onProgress: t => { if (t) add(t); saveGoal(state); },
    observe: async () => { const page = await currentPage(); noteVisionFailure(page); return page; },
    plan: (goal, page, observation, round, mode) => planTask(goal, page, {
      history: priorHistory, mode: mode || (round > 1 ? 'continue' : 'plan'),
      observation, screenshot: page?.screenshot || null, profile: businessProfile, taskBrain: state.understanding }),
    execute: async steps => {
      for (const st of steps) if (st.compose && st.value && isInstructionOrQuestion(st.value))
        st.value = fallbackCaption({ profile: businessProfile, topic: goalText, history: priorHistory, page: null });
      const tab = await observeTab();
      pageCache = null; // steps will change the page
      const r = await runSteps(goalText, steps, tab?.id);
      lastObserveBlocked = (r?.log || []).some(l => l.status === 'blocked');
      return r;
    },
  });
  await saveGoal(result.status === 'done' ? null : result.state);
  if (result.status === 'done') { add('✓ ' + (result.reply || 'Goal done.')); return result; }
  if (result.status === 'ready-approval') {
    const tab = await observeTab();
    pendingReady = { content: result.draft, finalStep: { ...result.finalStep, approved: true },
      tabId: tab?.id, goal: result.state };
    const m = add(`✅ Ready — I finished everything up to the final step (${result.state.stepsDone} steps, nothing submitted yet):\n\n“${result.draft}”\n\nApprove the final action? (or say “yes post it”)`);
    addActions(m, [
      ['Approve — do it', () => approveReadyPost(), true],
      ['Cancel', () => { pendingReady = null; add('Cancelled — draft left unposted. Say “continue” to resume this goal.'); }],
    ]);
    return result;
  }
  if (result.status === 'blocked') {
    const m = add('⏸ ' + (result.question || 'Blocked — goal saved, say “continue” to resume.'), 'warn');
    if (result.error) signInAction(m, result.error.kind);
    return result;
  }
  if (result.status === 'paused' || result.status === 'budget') {
    const m = add('Goal saved at step ' + result.state.stepsDone + ' — I’ll continue from here, no re-explaining needed.');
    addActions(m, [['Continue goal', () => resumeGoal('continue'), true],
      ['Cancel goal', () => { saveGoal(null); add('Goal cancelled.'); }]]);
    return result;
  }
  add('✕ ' + (result.reply || 'Could not finish this goal.'), 'warn');
  return result;
}
async function resumeGoal(answer) {
  if (!pendingGoal || busy) return;
  const state = pendingGoal; pendingGoal = null;
  state.round = 0; state.stepsDone = 0; state.noProgress = 0; // fresh budget chunk, same goal/log
  state.bannedSignatures = []; state.blockedCounts = {}; state.blockedTotal = 0; state.reviewerRounds = 0; // user input may correct the banned step
  setBusy(true);
  try { await runGoal(state.goal, [...history], { state,
    answer: /^(continue|resume|try again|go on|keep going)[.! ]*$/i.test(answer || '') ? '' : answer }); }
  catch (e) { add('✕ ' + e.message, 'warn'); }
  finally { setBusy(false); refreshTabLine(); }
}
// Back-compat wrapper (media post flow): prepared steps enter the same loop.
async function executeAndVerify(originalText, steps, priorHistory) {
  return runGoal(originalText, priorHistory, { initialSteps: steps });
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
    add('⚠ AI planner unavailable — ' + (plan.error?.message || 'no caption returned') + ' Using a built-in caption instead.', 'warn');
    const fb = fallbackCaption({ profile: businessProfile, topic: text, history: priorHistory, page });
    const site2 = /facebook|my page/i.test(text) || /facebook/.test(page?.url || '')
      ? { name: 'Facebook', url: 'https://www.facebook.com' } : null;
    pendingCompose = { site: site2 };
    return draftPost(fb, site2);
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
    { type: 'composeDraft', value: caption, mediaUrl: mediaUrl || null, compose: true, composeOpen: true,
      label: `Draft post with ${media} on Facebook` },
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
  if (/\b(see|watch|share|look at)\b.*\b(my )?(screen|browser|tab)\b/i.test(text) && !visionOn) {
    setVision(true);
    const ok = await ensureVisionPermission();
    add(ok ? '👁 Vision on with screenshot access ✓' : '👁 Vision on — screenshot access not granted yet, I’ll offer “Allow screenshots” if a capture fails. Vision stays on.');
  }
  if (pendingReady && /^(yes|yeah|yep|ok|okay|approve|approved|post it|yes post it|post it rn|post it now|go ahead|do it)[.! ]*$/i.test(text)) {
    return approveReadyPost();
  }
  if (pendingReady && /^(cancel|no|never ?mind|stop|don'?t post)[.! ]*$/i.test(text)) {
    pendingReady = null; add('Cancelled — draft left unposted.'); return;
  }
  if (pendingGoal && /^(cancel goal|forget it|never ?mind)[.! ]*$/i.test(text)) {
    await saveGoal(null); add('Goal cancelled — nothing else will run.'); return; }
  if (pendingGoal && (pendingGoal.question || /^(continue|resume|try again|go on|keep going|yes|ok|okay)[.! ]*$/i.test(text))) {
    return resumeGoal(text); }
  if (pendingDraft && /^(try now|try again|retry|here post for me|post for me here)[.! ]*$/i.test(text)) {
    const d = pendingDraft; pendingDraft = null;
    return draftPost(d.content, d.site, d.attempts + 1);
  }
  if (pendingCompose?.awaitingContent) {
    if (/^(cancel|never ?mind|stop|forget it)[.!]*$/i.test(text)) {
      pendingCompose = null; add('Okay, cancelled — nothing drafted or posted.'); return;
    }
    if (ACCESS_GRANT.test(text)) {
      add('Got it — access is on ✓ What should the post say? Type it exactly how you want it.'); return;
    }
    const site = pendingCompose.site, topic = pendingCompose.topic || '';
    pendingCompose = { site };
    await loadProfile();
    const resolved = resolveDraftContent(text, { profile: businessProfile, topic, history: priorHistory });
    if (resolved.generated) add('✍️ Drafting that for you:\n\n“' + resolved.content + '”');
    return draftPost(resolved.content, site);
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
    noteVisionFailure(page);
    const plan = await planTask(textForAI, page, { history: priorHistory,
      localHint: localHint(intent), screenshot: page?.screenshot || null, profile: await loadProfile() });
    if (plan.source === 'lbc-ai') {
      if (plan.reply) add(plan.reply);
      if (plan.question && !plan.steps?.length) { const g = createGoal(textForAI); g.status = 'blocked'; g.question = plan.question; await saveGoal(g); add(plan.question); return; }
      if (plan.steps?.length) {
        add('▶ Working on it — I’ll keep going until it’s done or ready for your final approval. Press Stop anytime.');
        await runGoal(textForAI, priorHistory, { initialSteps: plan.steps }); return; }
      if (!plan.reply && !plan.question) add(localAnswer(text, page));
      return;
    }
    // AI unavailable: say so plainly, then built-in fallback (never masked).
    const m = add('⚠ AI planner unavailable — ' + (plan.error?.message || 'unknown reason'), 'warn');
    signInAction(m, plan.error?.kind);
    if (intent.kind === 'compose') {
      // Fallback still WRITES the caption (profile + LBC Ultra update
      // context) — never ask, then type the user's instruction verbatim.
      await loadProfile();
      const caption = fallbackCaption({ profile: businessProfile, topic: text, history: priorHistory, page });
      pendingCompose = { site: intent.site };
      add('✍️ Built-in fallback caption (AI planner unavailable):\n\n“' + caption + '”');
      return draftPost(caption, intent.site);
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
stopBtn.onclick = async () => { stopRequested = true; await send('stopTask'); add('■ Stopping after this step — goal saved, say “continue” to resume.', 'warn'); };

$('vision').onclick = async () => {
  if (visionOn) { setVision(false); add('👁 Vision off — no screenshots will be taken.'); return; }
  setVision(true);
  const ok = await ensureVisionPermission(); // user gesture: Chrome prompt
  add('👁 Vision on — with each request I’ll screenshot the visible tab (browser tab only, not your whole computer) and send it + the page elements to LBC AI so I can see and verify. Screenshots are skipped on password pages. Tap 👁 or say “stop seeing” anytime.'
    + (ok ? ' Screenshot access granted ✓' : ' Screenshot access was not granted — vision stays on using page text/elements; tap 👁 off/on to retry the grant.'));
};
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
  try { const saved = resumableGoal((await chrome.storage.local.get(GOAL_KEY))[GOAL_KEY]);
    if (saved) { pendingGoal = saved;
      const m = add('⏸ Unfinished goal saved: “' + saved.goal + '” (' + (saved.log?.length || 0) + ' steps logged). Continue from where I stopped?');
      addActions(m, [['Continue goal', () => resumeGoal('continue'), true],
        ['Cancel goal', () => { saveGoal(null); add('Goal cancelled.'); }]]);
    } } catch {}
  add('Hi, I’m LBC Ultra. Give me one goal — I’ll understand it, make a checklist, and keep working until it’s done or ready for your final approval. My LBC mouse cursor stays visible inside the page, I keep your work tab pinned while I check other tabs, and I bring researched prices back to it. I ask approval only before the final post/submit/login/purchase.');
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
    const why = st === 'no-site-tab' ? 'Smart AI answers run through your signed-in lbchub.site tab — none is open right now; I’ll open one in the background when you ask. Browser control still works.'
      : st === 'session-expired' ? 'Your lbchub.site sign-in looks expired. Browser control still works.'
      : st === 'signed-out' ? 'Smart AI answers need you signed in at lbchub.site. Browser control still works.'
      : 'Smart AI answers are unavailable right now. Browser control still works.';
    const m = add(why, 'warn');
    if (['no-site-tab', 'signed-out', 'session-expired'].includes(st))
      addActions(m, [['Open lbchub.site to sign in', () => send('openSiteSignIn'), true]]);
  }
})();
