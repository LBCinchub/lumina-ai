// OpenAI managed agent (GPT-6.3 Astra) — server-side only.
// Secrets: OPENAI_API_KEY (required to enable), AGENT_ID (optional
// override; OPENAI_AGENT_ID accepted as alias; defaults to the owner's
// LBC Ultra agent). Never in frontend code.
// Any failure throws so callers fall back to the LBC API.
export const DEFAULT_OPENAI_AGENT_ID = 'agent_6b3054aefc7c81918c9342859091122b';
const BASE = 'https://api.openai.com/v1/agents/sessions';

async function secret(name: string): Promise<string> {
  try { const r: any = await import('base44:runtime'); const v = r?.secrets?.get?.(name); if (v) return String(v).trim(); } catch (_) {}
  try { return ((globalThis as any).Deno?.env?.get?.(name) || '').trim(); } catch { return ''; }
}
// Owner may paste a secret with surrounding quotes/spaces — strip them
// so a quoted value does not silently 401 and mask as "agent down".
const clean = (v: unknown) => String(v || '').trim().replace(/^["']|["']$/g, '').trim();
export async function openAiAgentConfig(env?: Record<string,string>) {
  const key = clean(env ? env.OPENAI_API_KEY : await secret('OPENAI_API_KEY'));
  // AGENT_ID is the owner's secret name; OPENAI_AGENT_ID kept as alias.
  const agentId = clean(env ? (env.AGENT_ID || env.OPENAI_AGENT_ID)
    : (await secret('AGENT_ID') || await secret('OPENAI_AGENT_ID')));
  return { key, agentId: agentId || DEFAULT_OPENAI_AGENT_ID };
}
export function agentInput(prompt: string, images: string[] = []) {
  if (!images.length) return prompt;
  return [{ role: 'user', type: 'message', content: [
    ...images.slice(0,3).map(image_url => ({ type: 'input_image', image_url })),
    { type: 'input_text', text: prompt },
  ]}];
}
export function extractAgentText(payload: any): string {
  const items = Array.isArray(payload) ? payload : (payload?.data || payload?.items || []);
  let fallback = '';
  for (const item of items) {
    if (item?.type !== 'message' || item?.role !== 'assistant') continue;
    const text = (Array.isArray(item.content) ? item.content : [{type:'output_text',text:String(item.content||'')}]).filter((c:any)=>c?.type==='output_text').map((c:any)=>c.text||'').join('').trim();
    if (!text) continue;
    if (item.phase === 'final_answer') return text;
    fallback = text;
  }
  return fallback;
}
export async function invokeOpenAiAgent(prompt: string, opts: any = {}): Promise<string> {
  const fetchFn = opts.fetchFn || fetch;
  const { key, agentId } = opts.config || await openAiAgentConfig(opts.env);
  if (!key) throw new Error('OPENAI_API_KEY not configured');
  const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'OpenAI-Beta': 'agents=v1' };
  const timeoutMs = opts.timeoutMs ?? 60000;
  const deadline = Date.now() + timeoutMs;
  const create = await fetchFn(BASE, { method:'POST', headers, signal: AbortSignal.timeout(Math.min(30000, timeoutMs)),
    body: JSON.stringify({ agent_id: agentId, input: agentInput(prompt, opts.images || []) }) });
  const session: any = await create.json().catch(()=>({}));
  if (!create.ok || !session?.id) throw new Error(`OpenAI agent session failed (${create.status})`);
  const sleep = opts.sleep || ((ms:number)=>new Promise(r=>setTimeout(r,ms)));
  while (Date.now() < deadline) {
    const [sRes, iRes] = await Promise.all([
      fetchFn(`${BASE}/${encodeURIComponent(session.id)}`, { headers, signal: AbortSignal.timeout(15000) }),
      fetchFn(`${BASE}/${encodeURIComponent(session.id)}/items?limit=500`, { headers, signal: AbortSignal.timeout(15000) }),
    ]);
    const s: any = await sRes.json().catch(()=>({}));
    const items: any = await iRes.json().catch(()=>({}));
    if (!sRes.ok) throw new Error(`OpenAI agent status failed (${sRes.status})`);
    if (!iRes.ok) throw new Error(`OpenAI agent items failed (${iRes.status})`);
    const text = extractAgentText(items);
    if (s.status === 'idle' && text) return text;
    if (s.status === 'idle') throw new Error('OpenAI agent idle with no answer');
    if (['failed','cancelled','expired','requires_action','completed'].includes(s.status)) throw new Error(`OpenAI agent session ${s.status}`);
    await sleep(opts.pollMs ?? 1500);
  }
  try { await fetchFn(`${BASE}/${encodeURIComponent(session.id)}/events`, { method:'POST', headers, signal: AbortSignal.timeout(5000), body: JSON.stringify([{ type:'agent.session.input.cancel' }]) }); } catch (_) {}
  throw new Error('OpenAI agent session timed out');
}
