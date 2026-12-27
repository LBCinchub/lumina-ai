import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { invokeOpenAiAgent } from '../../shared/openAiAgent.ts';
import { isVisionDenial } from '../../shared/lbcAi.ts';
// LBC Ultra Chrome extension planner. Auth required; server secrets only.
// Primary brain: owner's OpenAI LBC Ultra agent (gpt-6.3-astra) when
// OPENAI_API_KEY is set; fallback: unified lbc-ai-api /v1/chat
// (LBC_API_KEY). Media generation stays on the LBC API. Returns
// {reply, steps[]} — callers sanitize + approval-gate risky steps.
//
// Auth/CORS reality (verified live 2026-12-24): site auth is a token in
// localStorage (base44_access_token), NOT a cookie, so an extension fetch
// with credentials:'include' can never authenticate here — and the
// gateway's wildcard CORS (access-control-allow-origin: *) makes the
// browser reject reading credentialed responses, so the extension used
// to fail silently into its local search fallback. The supported path is
// the signed-in lbchub.site page calling this via base44.functions.invoke
// and dispatching sanitized steps to the extension. For direct extension
// calls we still answer OPTIONS and reflect chrome-extension:// origins
// (no credentials) with clear JSON errors, so a caller can surface the
// real reason (signed_out / planner_not_configured) instead of guessing.
const EXT_ORIGIN = /^chrome-extension:\/\/[a-z]{32}$/;
function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') || '';
  if (EXT_ORIGIN.test(origin) || origin === 'https://lbchub.site' || origin === 'https://www.lbchub.site') {
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '600',
      Vary: 'Origin',
    };
  }
  return {};
}
function json(req: Request, body: unknown, status = 200) {
  return Response.json(body, { status, headers: corsHeaders(req) });
}
async function lbcApiKey(): Promise<string> {
  try { const r: any = await import('base44:runtime'); const v = r?.secrets?.get?.('LBC_API_KEY'); if (v) return String(v).trim(); } catch (_) {}
  try { return ((globalThis as any).Deno?.env?.get?.('LBC_API_KEY') || '').trim(); } catch (_) { return ''; }
}
export default async function (req: Request) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req) });
  if (req.method !== 'POST') return json(req, { error: 'method_not_allowed', message: 'POST only.' }, 405);
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) {
      return json(req, {
        error: 'signed_out',
        message: 'Sign in at lbchub.site for smart planning. The extension alone cannot sign you in.',
      }, 401);
    }
    const body = await req.json().catch(() => ({}));
    const key0 = await lbcApiKey();
    // Media generation via existing LBC AI API (no new connection).
    if (body.action === 'media' || body.action === 'mediaStatus') {
      if (!key0) return json(req, { error: 'planner_not_configured', message: 'Media not set up on the server (LBC_API_KEY).' }, 503);
      const auth = { Authorization: `Bearer ${key0}`, 'Content-Type': 'application/json' };
      try {
        if (body.action === 'mediaStatus') {
          const r = await fetch(`https://lbc-ai-api.vercel.app/v1/video/status?request_id=${encodeURIComponent(String(body.requestId || ''))}`,
            { headers: auth, signal: AbortSignal.timeout(30000) });
          const d: any = await r.json().catch(() => ({}));
          if (!r.ok) return json(req, { error: 'media_unavailable', message: 'Video status unavailable.' }, 502);
          return json(req, { status: d.status || 'IN_PROGRESS', mediaUrl: d.video_url || d.url || null });
        }
        const prompt = String(body.mediaPrompt || body.text || '').slice(0, 2000);
        if (body.mediaType === 'video') {
          const r = await fetch('https://lbc-ai-api.vercel.app/v1/video', { method: 'POST', headers: auth,
            body: JSON.stringify({ prompt, duration_seconds: 8, aspect_ratio: '9:16', audio: true }),
            signal: AbortSignal.timeout(30000) });
          const d: any = await r.json().catch(() => ({}));
          if (!r.ok || !d.request_id) return json(req, { error: 'media_unavailable', message: 'Video generation unavailable right now — I can still draft the post text.' }, 502);
          return json(req, { status: 'IN_QUEUE', requestId: d.request_id });
        }
        const r = await fetch('https://lbc-ai-api.vercel.app/v1/image', { method: 'POST', headers: auth,
          body: JSON.stringify({ prompt, size: '1024x1024' }), signal: AbortSignal.timeout(120000) });
        const d: any = await r.json().catch(() => ({}));
        const url = d.image_url || d.url || (d.image_base64 ? `data:image/png;base64,${d.image_base64}` : null);
        if (!r.ok || !url) return json(req, { error: 'media_unavailable', message: 'Picture generation unavailable right now — I can still draft the post text.' }, 502);
        return json(req, { status: 'COMPLETED', mediaUrl: String(url).slice(0, 2000000) });
      } catch (_) { return json(req, { error: 'media_unavailable', message: 'Media generation failed — I can still draft the post text.' }, 502); }
    }
    const text = String(body.text || '').trim().slice(0, 4000);
    if (!text) return json(req, { error: 'no_task', message: 'No task given.' }, 400);
    const elements = Array.isArray(body.page?.elements) ? body.page.elements.slice(0, 120)
      .map((e: any) => `- "${String(e.label || '').slice(0, 120)}" role=${e.role || ''} type=${e.type || ''} at x=${e.x},y=${e.y}${e.disabled ? ' disabled' : ''}`).join('\n') : '';
    const page = body.page ? `\nCurrent page: ${String(body.page.title || '').slice(0, 200)} ${String(body.page.url || '').slice(0, 500)}\n${String(body.page.text || '').slice(0, 6000)}${elements ? `\nVisible elements (x,y are 0-1000 relative coordinates — use target label and/or x,y in click/type steps):\n${elements}` : ''}` : '\nCurrent page: (unreadable — ask only if essential)';
    const shot = typeof body.screenshot === 'string' && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(body.screenshot) && body.screenshot.length <= 2000000
      ? body.screenshot : '';
    const history = Array.isArray(body.history) ? body.history.slice(-12)
      .filter((h: any) => h && ['user', 'assistant'].includes(h.role) && h.text)
      .map((h: any) => `${h.role}: ${String(h.text).slice(0, 1000)}`).join('\n') : '';
    const localHint = body.localHint ? `\nLocal parser hint (may be wrong — you decide): ${JSON.stringify(body.localHint).slice(0, 1500)}` : '';
    const observation = body.observation ? `\nObservation after executing steps: ${JSON.stringify(body.observation).slice(0, 8000)}` : '';
    const mode = body.mode === 'verify' ? 'verify' : body.mode === 'continue' ? 'continue' : 'plan';
    const taskBrain = body.taskBrain ? `\nOrganized task understanding so far (refine it, update checklist statuses honestly): ${JSON.stringify(body.taskBrain).slice(0, 3000)}` : '';
    const profile = body.profile ? `\nSaved LBC business profile (use it, do not ask again): ${JSON.stringify(body.profile).slice(0, 2000)}` : '';
    const key = await lbcApiKey();
    const prompt = `You are LBC Ultra, an intelligent browser agent controlling the user's real Chrome from a side-panel chat. Understand vague, typo-filled, spoken requests EXACTLY as intended, using conversation history and the current page. Resolve "this/that/it/my page/here" from context. Do what was asked — never substitute a web search, a generic answer, or a different task.
Respond JSON ONLY: {"reply":"short plain-language reply","question":"","done":false,"caption":"","mediaPrompt":"","understanding":{"intent":"...","goal":"...","entities":{},"constraints":[],"checklist":[{"id":"c1","label":"...","status":"pending|doing|done|blocked"}],"successCriteria":"evidence that proves done","unknowns":[],"approvalAtEnd":false,"calculations":{}},"steps":[{"type":"open|search|click|type|fill|select|scroll|read|wait|customerSearch|mouseMove|mouseHover|mouseClick|mouseDrag|mouseScroll","url":"optional","query":"optional","target":"visible text/label","selector":"optional CSS selector","x":0,"y":0,"toTarget":"drag destination label","toX":0,"toY":0,"button":"left|right","clickCount":1,"deltaY":600,"value":"text to type","direction":"down","label":"human step","risky":false,"composeOpen":false,"compose":false,"finalSubmit":false,"tabRole":"work|research"}]}
ORGANIZED BRAIN: FIRST understand the task — fill understanding every round: intent, exact goal, entities (site/page/product/person/content), constraints, checklist with honest statuses (done only with page evidence), successCriteria, unknowns. Plan steps that advance the checklist; after observation, update statuses and replan — never repeat a done item, never claim done without evidence. MOUSE CONTROL: a visible LBC cursor moves inside the page. Prefer mouseClick for visual/icon/coordinate targets, mouseHover for menus/tooltips, mouseDrag (target+toTarget or x,y+toX,toY) for drag/drop/sliders, mouseScroll for wheel scrolling, mouseMove to show/point. Coordinates are 0-1000 relative; target label/selector is more reliable when known — give both when possible. Mouse cannot leave Chrome or move the OS mouse. Rules: max 12 steps. Only search when explicitly asked. Conversational/opinion/improvement questions: steps=[], answer concretely in reply from page+history. Summarize/read: summarize provided page text in reply, steps=[]. Known sites open directly (GitHub https://github.com, Gmail https://mail.google.com, YouTube https://www.youtube.com, LBC Ultra/Hub/AI https://lbchub.site, Facebook https://www.facebook.com). Check a site: open then read, report signed-in state. Post/compose without content: propose a good draft yourself from context — steps: click composer (composeOpen=true, targets via target "Create a post"), type draft (compose=true), click Post (finalSubmit=true, risky=true); panel approval-gates only the final click. Clarification: set question ONLY when missing information truly changes the action and cannot be inferred; otherwise act on the reasonable interpretation and state it in reply. Prepare EVERYTHING autonomously (navigate, click, type, draft, select options) without asking approval per step; mark ONLY the final irreversible click finalSubmit=true risky=true (post/submit/send/purchase/book/delete, or login submit after user entered credentials). Panel shows a ready preview and asks ONE approval at the end. TAB DISCIPLINE (critical): the user's current tab is the pinned WORK tab (e.g. LBC Auto invoice/estimate). NEVER open lbchub.site / LBC Ultra home during a task — planning already runs there in the background; opening it steals the user from their work. To check prices/market/other sites: open with tabRole=research, read, then return with an open step for the work site with tabRole=work (panel activates the exact work tab without reloading, form kept) and type the researched values into the estimate/invoice fields (tabRole=work). Observation researchNotes already carry values found earlier — use them, do not re-research. Observation tabSession shows work/research URLs and current role; stay ahead: one trip to research, one trip back, no switching loops, no reopening pages already open. ESTIMATE WORKFLOW (exact, keep going until ready): 1) customerSearch step with value=customer name or phone — it types into the ACTUAL customer filter (Search By Name, Phone, Email, Or Vehicle) and clicks the matching card; NEVER use global Search Everything for a customer, never mouseClick a search box then type separately. 2) Open New Estimate for that customer/vehicle. 3) Research tab: market price of the part AND labor hours needed for the job. 4) Return to work tab (activate, no reload), fill part line with the researched market price. 5) Labour line = labor hours x LBC Auto shop rate — read the rate from the LBC Auto form/settings/page or Observation.estimate; never invent a rate. 6) Fill labour hours/rate/amount, verify part+labour totals by reading the form. 7) Ready preview, final save/submit only with approval. Put every number in understanding.calculations {partPrice,partQty,partTotal,laborHours,laborRate,laborTotal,subtotal} and show the arithmetic in reply. Observation.estimate already carries deterministic math + missing pieces — use it, fill only what is missing, do not re-research values already carried. ROLES: you are the PLANNER; the panel EXECUTES with a visible mouse; a VERIFIER checks the page; a REVIEWER gate sends wrong/incomplete work back before ready — so return steps that produce evidence (read after filling, totals visible). If Observation says mustUseDifferentStrategy or lists bannedSignatures, that exact step is banned: choose a different route (customerSearch, click by label, type named field, read first). Browse human-paced: few steps, read before clicking, no rapid repeated searches. If a page shows CAPTCHA/rate-limit, stop and ask user — never bypass. Never ask for passwords/payment. ${mode === 'verify' ? 'VERIFY MODE: judge from the Observation + current page whether the original task actually completed. If done: done=true, steps=[], reply confirms exactly what happened with evidence from the page. If not done or wrong: done=false and give corrective steps (or question if user input is essential). Never claim success the observation does not support.' : mode === 'continue' ? 'CONTINUE MODE (autonomous goal loop): this is ONE goal the panel executes round after round without the user driving. From the Observation (round, stepsDone, log, user answer if any) + current page/screenshot, decide: goal fully done -> done=true, steps=[], reply with evidence. Not done -> give the NEXT concrete steps toward the same goal (do not repeat steps the log shows already succeeded; if a step was blocked, choose a different route). Set question ONLY for essential info only the user has (or CAPTCHA/login/payment). Never ask approval for ordinary steps and never tell the user to do a step you can do. Keep reply to one short progress line.' : 'PLAN MODE: give the steps that fully complete the task, ending with read when the result must be checked.'}${taskBrain}${profile}${history ? `\nConversation history:\n${history}` : ''}${localHint}${observation}${page}
${shot ? '\nA screenshot of the visible tab is attached — use it together with the element list to see layout, state, and exact targets.' : ''}\nTask: ${text}`;
    // Primary: OpenAI LBC Ultra agent (same brain as chat/research/
    // vision via invokeLbcAi). Only a parseable plan is accepted — prose
    // or a screenshot denial falls back to the LBC API planner below, so
    // the extension never receives steps it cannot execute.
    let raw = '';
    let visionUsed = false;
    let provider = 'lbc'; // diagnostics: which brain planned this
    try {
      const agentText = await invokeOpenAiAgent(prompt, { images: shot ? [shot] : [], timeoutMs: 55000 });
      const candidate = String(agentText || '').replace(/```json|```/g, '').trim();
      const parsedAgent = JSON.parse(candidate.slice(candidate.indexOf('{'), candidate.lastIndexOf('}') + 1));
      if (parsedAgent && (typeof parsedAgent.reply === 'string' || Array.isArray(parsedAgent.steps))
        && !(shot && isVisionDenial(String(parsedAgent.reply || '')))) {
        raw = candidate;
        visionUsed = !!shot;
        provider = 'agent';
      }
    } catch (_) { /* fall back to LBC API */ }
    if (!raw) {
      if (!key) return json(req, { error: 'planner_not_configured', message: 'Planner not set up on the server (set OPENAI_API_KEY or LBC_API_KEY).' }, 503);
      // balanced, not fast: this is the agent's brain — vague requests need
      // real reasoning, and 'fast' felt like dumb local rules to the user.
      const callApi = (withShot: boolean) => fetch('https://lbc-ai-api.vercel.app/v1/chat', {
        method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: prompt, tier: 'balanced',
          ...(withShot && shot ? { image_base64: shot.split(',')[1], image_mime: shot.startsWith('data:image/png') ? 'image/png' : 'image/jpeg', images: [shot] } : {}) }),
        signal: AbortSignal.timeout(60000),
      });
      let up = await callApi(true);
      visionUsed = !!shot && up.ok;
      if (!up.ok && shot) { up = await callApi(false); visionUsed = false; } // API may not accept images: elements+text still plan
      const data: any = await up.json().catch(() => ({}));
      if (!up.ok) return json(req, { error: 'planner_unavailable', message: 'Planner unavailable right now — simple steps can still run.' }, 502);
      raw = String(data.text || '').replace(/```json|```/g, '').trim();
    }
    try {
      const parsed = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
      return json(req, { reply: String(parsed.reply || '').slice(0, 3000),
        question: String(parsed.question || '').slice(0, 500), done: !!parsed.done, caption: String(parsed.caption || '').slice(0, 2000), mediaPrompt: String(parsed.mediaPrompt || '').slice(0, 1000),
        visionUsed, provider, understanding: parsed.understanding || null, steps: Array.isArray(parsed.steps) ? parsed.steps.slice(0, 12) : [] });
    } catch { return json(req, { reply: raw.slice(0, 3000), question: '', done: false, visionUsed, provider, steps: [] }); }
  } catch (_) {
    return json(req, { error: 'planner_failed', message: 'Planner failed — simple steps can still run.' }, 500);
  }
}
