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
// Split assistant messages by phase: only a final_answer (or a legacy
// unphased message) can ever be the answer. Commentary/analysis-phase
// text ("Let me look at that photo…") is progress narration, never a
// reply — returning it from a failed/cancelled session was the PR #77
// reviewer failure.
export function extractAgentAnswer(payload: any): { final: string; unphased: string } {
  const items = Array.isArray(payload) ? payload : (payload?.data || payload?.items || []);
  let final = ''; let unphased = '';
  for (const item of items) {
    if (item?.type !== 'message' || item?.role !== 'assistant') continue;
    const text = (Array.isArray(item.content) ? item.content : [{type:'output_text',text:String(item.content||'')}]).filter((c:any)=>c?.type==='output_text' || c?.type==='text').map((c:any)=>c.text||'').join('').trim();
    if (!text) continue;
    if (item.phase === 'final_answer') { if (!final) final = text; }
    else if (!item.phase) unphased = text;
    // Any other explicit phase (commentary, analysis, …) is not an answer.
  }
  return { final, unphased };
}
export function extractAgentText(payload: any): string {
  const { final, unphased } = extractAgentAnswer(payload);
  return final || unphased;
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
    // Poll fetches must not overshoot the caller's deadline.
    const pollSignal = () => AbortSignal.timeout(Math.max(1000, Math.min(15000, deadline - Date.now())));
    const [sRes, iRes] = await Promise.all([
      fetchFn(`${BASE}/${encodeURIComponent(session.id)}`, { headers, signal: pollSignal() }),
      fetchFn(`${BASE}/${encodeURIComponent(session.id)}/items?limit=500`, { headers, signal: pollSignal() }),
    ]);
    const s: any = await sRes.json().catch(()=>({}));
    const items: any = await iRes.json().catch(()=>({}));
    if (!sRes.ok) throw new Error(`OpenAI agent status failed (${sRes.status})`);
    if (!iRes.ok) throw new Error(`OpenAI agent items failed (${iRes.status})`);
    const { final, unphased } = extractAgentAnswer(items);
    const answer = final || unphased;
    // Only a successfully finished session returns an answer: 'completed'
    // (may end there instead of returning to 'idle') or 'idle' awaiting
    // input, and only final/unphased text — never commentary.
    if (s.status === 'completed' || s.status === 'idle') {
      if (answer) return answer;
      throw new Error(`OpenAI agent ${s.status} with no final answer`);
    }
    // Every other terminal status throws so callers fall back to the LBC
    // API — even if text is present, a failed/cancelled/expired session's
    // last message is commentary or a partial, not a trustworthy reply.
    if (['failed','cancelled','expired','requires_action'].includes(s.status)) {
      throw new Error(`OpenAI agent session ${s.status}`);
    }
    await sleep(Math.min(opts.pollMs ?? 1500, Math.max(0, deadline - Date.now())));
  }
  try { await fetchFn(`${BASE}/${encodeURIComponent(session.id)}/events`, { method:'POST', headers, signal: AbortSignal.timeout(1500), body: JSON.stringify([{ type:'agent.session.input.cancel' }]) }); } catch (_) {}
  throw new Error('OpenAI agent session timed out');
}
