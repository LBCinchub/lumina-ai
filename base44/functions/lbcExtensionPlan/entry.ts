import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
// LBC Ultra Chrome extension planner. Auth required, LBC_API_KEY server-side
// only (secrets.get first), calls unified lbc-ai-api /v1/chat. Returns
// {reply, steps[]} — extension sanitizes + approval-gates risky steps.
async function lbcApiKey(): Promise<string> {
  try { const r: any = await import('base44:runtime'); const v = r?.secrets?.get?.('LBC_API_KEY'); if (v) return String(v).trim(); } catch (_) {}
  try { return ((globalThis as any).Deno?.env?.get?.('LBC_API_KEY') || '').trim(); } catch (_) { return ''; }
}
export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const text = String(body.text || '').trim().slice(0, 4000);
    if (!text) return Response.json({ error: 'No task.' }, { status: 400 });
    const page = body.page ? `\nCurrent page: ${String(body.page.title||'').slice(0,200)} ${String(body.page.url||'').slice(0,500)}\n${String(body.page.text||'').slice(0,6000)}` : '';
    const key = await lbcApiKey();
    if (!key) return Response.json({ error: 'Planner not set up (LBC_API_KEY).' }, { status: 503 });
    const prompt = `You are LBC Ultra, a browser agent in the user's Chrome. Plan the task as JSON ONLY: {"reply":"short friendly reply","steps":[{"type":"open|search|click|type|fill|scroll|read|wait","url":"optional","query":"optional","target":"visible text/label","value":"text to type","direction":"down","label":"human step","risky":false}]}
Rules: max 12 steps. End with read when info is needed. Mark risky=true for submit/login/purchase/send/delete/book/pay. Never ask for passwords/payment. If just chat/question with page context, steps=[] and answer in reply.${page}\nTask: ${text}`;
    const up = await fetch('https://lbc-ai-api.vercel.app/v1/chat', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: prompt, tier: 'fast' }), signal: AbortSignal.timeout(60000),
    });
    const data: any = await up.json().catch(() => ({}));
    if (!up.ok) return Response.json({ error: 'Planner unavailable.' }, { status: 502 });
    const raw = String(data.text || '').replace(/```json|```/g, '').trim();
    try { const parsed = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
      return Response.json({ reply: String(parsed.reply || '').slice(0, 2000), steps: Array.isArray(parsed.steps) ? parsed.steps.slice(0, 12) : [] });
    } catch { return Response.json({ reply: raw.slice(0, 2000), steps: [] }); }
  } catch (_) { return Response.json({ error: 'Planner failed.' }, { status: 500 }); }
}
