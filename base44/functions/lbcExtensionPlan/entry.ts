import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
// LBC Ultra Chrome extension planner. Auth required, LBC_API_KEY server-side
// only (secrets.get first), calls unified lbc-ai-api /v1/chat. Returns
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
    const text = String(body.text || '').trim().slice(0, 4000);
    if (!text) return json(req, { error: 'no_task', message: 'No task given.' }, 400);
    const page = body.page ? `\nCurrent page: ${String(body.page.title || '').slice(0, 200)} ${String(body.page.url || '').slice(0, 500)}\n${String(body.page.text || '').slice(0, 6000)}` : '';
    const key = await lbcApiKey();
    if (!key) return json(req, { error: 'planner_not_configured', message: 'Planner not set up on the server (LBC_API_KEY).' }, 503);
    const prompt = `You are LBC Ultra, a browser agent controlling the user's real Chrome. Plan the task as JSON ONLY: {"reply":"short friendly reply in plain language","steps":[{"type":"open|search|click|type|fill|scroll|read|wait","url":"optional","query":"optional","target":"visible text/label","value":"text to type","direction":"down","label":"human step","risky":false}]}
Rules: max 12 steps. You CONTROL the browser — never degrade a command into a web search. Only use a search step when the user explicitly asks to search/look up. Greetings, chat, and CONVERSATIONAL QUESTIONS (how/what/why, 'how can we improve X', 'what can we improve here', opinions, explanations): steps=[] and ANSWER the question in reply, using the Current page context when provided — concrete, specific suggestions, never refuse, never suggest Googling it. If asked to summarize/read the page, summarize the provided page text in reply (short bullets), steps=[]. Known sites open directly with their real URL (GitHub/git hub -> https://github.com, Gmail -> https://mail.google.com, YouTube -> https://www.youtube.com, LBC Ultra/LBC Hub/LBC AI -> https://lbchub.site, Facebook -> https://www.facebook.com). Tolerate typos (cab=can, chek=check, githb=github). "Check/connect/sign in to my <site>": open that site, then read the page and report what you see (signed in or not); mark any sign-in click risky=true. End with read when info is needed. Mark risky=true for submit/login/purchase/send/delete/book/pay. Never ask for passwords/payment.${page}
Task: ${text}`;
    const up = await fetch('https://lbc-ai-api.vercel.app/v1/chat', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: prompt, tier: 'fast' }), signal: AbortSignal.timeout(60000),
    });
    const data: any = await up.json().catch(() => ({}));
    if (!up.ok) return json(req, { error: 'planner_unavailable', message: 'Planner unavailable right now — simple steps can still run.' }, 502);
    const raw = String(data.text || '').replace(/```json|```/g, '').trim();
    try {
      const parsed = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
      return json(req, { reply: String(parsed.reply || '').slice(0, 2000), steps: Array.isArray(parsed.steps) ? parsed.steps.slice(0, 12) : [] });
    } catch { return json(req, { reply: raw.slice(0, 2000), steps: [] }); }
  } catch (_) {
    return json(req, { error: 'planner_failed', message: 'Planner failed — simple steps can still run.' }, 500);
  }
}
