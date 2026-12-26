// LBC AI API client — server-side only (Base44 backend functions / shared).
//
// Replaces base44.integrations.Core.InvokeLLM so this app runs on the
// owner's own unified LBC AI API (https://lbc-ai-api.vercel.app) instead
// of Base44 AI credit.
//
// Setup (required once per app): set LBC_API_KEY as a secret in Base44
// for this app, using the same custom password configured in Vercel for
// lbc-ai-api. Never put the value in code, frontend files, or chat.
//
// Fallback: if LBC_API_KEY is not set, calls fall back to Base44
// InvokeLLM so nothing breaks before the secret is added. Once the
// secret is set, all calls go to the LBC AI API and Base44 AI credit
// is no longer used for these calls.
//
// Known differences vs Base44 InvokeLLM:
// - add_context_from_internet: the LBC API has no live-web tool yet, so
//   live-search calls route to Base44 InvokeLLM (Gemini grounding) —
//   real search with citations, never a fake "searched" answer.
// - file_urls: URLs are passed to the model as references in the prompt;
//   file contents are not fetched by the API yet.

import { hostedLiveSearch, deriveSearchQuery, sourcesPromptBlock, sourcesFooter, filterRelevantSources, currentDateLine } from './liveSearch.ts';
import { lbcApiKey } from './lbcApiKey.ts';
const LBC_AI_API_URL = 'https://lbc-ai-api.vercel.app/v1/chat';

export interface InvokeLbcAiParams {
  prompt: string;
  model?: string;
  add_context_from_internet?: boolean;
  response_json_schema?: Record<string, unknown>;
  file_urls?: string[];
  [key: string]: unknown;
}

// Map Base44 model names to LBC API tiers. Default is the cheap/fast
// tier to preserve credit; only clearly heavy models go higher.
export function tierForModel(model?: unknown): 'fast' | 'balanced' | 'best' {
  const m = String(model || '').toLowerCase();
  if (/opus|ultra|max/.test(m)) return 'best';
  if (/sonnet|_pro\b|pro$|gpt_5$|gpt-5$/.test(m)) return 'balanced';
  return 'fast'; // flash, mini, haiku, unknown, or no model
}

function parseJsonReply(text: string): unknown {
  const cleaned = text.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new Error('LBC AI API returned non-JSON output for a JSON-schema request');
  }
}

/**
 * InvokeLLM-compatible call.
 * @param client Base44 client (or asServiceRole) — used only for the
 *               no-secret fallback to Base44 InvokeLLM.
 * @param params Same shape as Core.InvokeLLM params.
 * @returns String reply, or parsed object when response_json_schema is set.
 */
export async function invokeLbcAi(client: any, params: InvokeLbcAiParams): Promise<any> {
  let citeSources: any[] = [];
  const { onLiveSearchStatus: _cb, ...cleanParams } = params as any; if (!params.add_context_from_internet) params = cleanParams;
  // Live web search must actually search. The LBC API cannot, so grounded
  // calls go through Base44 InvokeLLM even when LBC_API_KEY is set.
  if (params.add_context_from_internet) {
    const { onLiveSearchStatus, live_search_query: _q, timezone: _tz, ...grounded } = params as any;
    try {
      const out = await client.integrations.Core.InvokeLLM({ ...grounded, model: params.model || 'gemini_3_flash' });
      if (params.response_json_schema) { onLiveSearchStatus?.({ requested: true, used: true, degraded: false, provider: 'grounded' }); return out; }
      const text = typeof out === 'string' ? out : String(out?.content || '');
      const query = deriveSearchQuery(String(params.prompt || ''), (params as any).live_search_query);
      const links=[...text.matchAll(/\[([^\]]+)\]\(<?(https?:\/\/[^)>\s]+)>?\)/g)].map(m=>({title:m[1],url:m[2],snippet:''}));
      if (links.length && filterRelevantSources(query,links).length===links.length) { onLiveSearchStatus?.({ requested: true, used: true, degraded: false, provider: 'grounded' }); return out; }
      // No relevant citations in grounded text: fetch relevant sources and
      // re-synthesize below so claims come from them, never staple junk on.
      const sources = await hostedLiveSearch(query, fetch, { timezone:(params as any).timezone }).catch(() => []);
      if (sources.length) {
        citeSources = sources; onLiveSearchStatus?.({ requested: true, used: true, degraded: false, provider: 'hosted_search', sources: sources.map(s => s.url) });
        params = { ...params, add_context_from_internet: false, prompt: String(params.prompt || '') + sourcesPromptBlock(sources, currentDateLine(Date.now(), (params as any).timezone)) };
      } else {
        onLiveSearchStatus?.({ requested: true, used: false, degraded: true, error_code: 'no_citable_sources' });
        params = { ...params, add_context_from_internet: false, prompt: String(params.prompt || '') + '\n\n' + currentDateLine(Date.now(), (params as any).timezone) + '\nNote: live search returned no relevant citable sources. Say so plainly and do not invent current facts or citations.' };
      }
    } catch (e) {
      console.error('live search grounding failed', String((e as any)?.message || e).slice(0, 200));
      // Hosted fallback: grounded InvokeLLM failed (often credits) — fetch
      // real search results ourselves and cite them, instead of answering
      // "live search disabled" while the toggle says on.
      const sources = await hostedLiveSearch(deriveSearchQuery(String(params.prompt || ''), (params as any).live_search_query), fetch, { timezone:(params as any).timezone }).catch(() => []);
      if (sources.length) {
        citeSources = sources;
        onLiveSearchStatus?.({ requested: true, used: true, degraded: false, provider: 'hosted_search', sources: sources.map(s => s.url) });
        params = { ...params, add_context_from_internet: false,
          prompt: String(params.prompt || '') + sourcesPromptBlock(sources, currentDateLine(Date.now(), (params as any).timezone)) };
      } else {
        onLiveSearchStatus?.({ requested: true, used: false, degraded: true, error_code: 'grounding_unavailable' });
        if (!(await lbcApiKey())) throw e;
        params = { ...params, add_context_from_internet: false,
          prompt: String(params.prompt || '') + '\n\nNote: live web search failed for this answer. Say so plainly, state uncertainty, and do not invent sources or citations.' };
      }
    }
  }
  const key = await lbcApiKey();
  if (!key) {
    // Fallback until the owner adds the LBC_API_KEY secret in Base44.
    const {onLiveSearchStatus:_s,live_search_query:_q,timezone:_tz,...rest}=params as any; const out = await client.integrations.Core.InvokeLLM(rest); return !params.response_json_schema && citeSources.length && typeof out==='string' && !/\]\(<?https?:\/\//.test(out) ? out + sourcesFooter(citeSources) : out;
  }

  let prompt = String(params.prompt || '');
  // Real vision: fetch attached images (own media host only, SSRF-safe) and
  // send base64 to LBC API like lbcExtensionPlan does — URL-as-text is blind.
  const images: string[] = []; let firstMime = 'image/jpeg';
  for (const u of (Array.isArray(params.file_urls) ? params.file_urls.slice(0,3) : [])) {
    try {
      let raw=String(u); let trustedSigned=false;
      if (!/^https:\/\//i.test(raw)) { const signed=await client?.integrations?.Core?.CreateFileSignedUrl?.({file_uri:raw}).catch(()=>null); raw=signed?.signed_url||''; trustedSigned=!!raw; if(!raw) continue; }
      const url = new URL(raw);
      if (url.protocol !== 'https:' || !(url.host==='media.base44.com' || (trustedSigned && (url.host.endsWith('.base44.com')||url.host==='storage.googleapis.com')))) continue;
      const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
      const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!r.ok || !['image/png','image/jpeg','image/webp','image/gif'].includes(type)) continue;
      const declared = Number(r.headers.get('content-length') || 0);
      if (declared > 4*1024*1024) continue;
      const buf = new Uint8Array(await r.arrayBuffer());
      if (!buf.length || buf.length > 4*1024*1024) continue;
      let bin = ''; for (let i=0;i<buf.length;i+=32768) bin += String.fromCharCode(...buf.subarray(i,i+32768));
      if (!images.length) firstMime = type;
      images.push(`data:${type};base64,${btoa(bin)}`);
    } catch (_) { /* named below */ }
  }
  if (images.length) prompt += '\n\nAn image is attached to this message and included above. Look at it and answer about what you actually see; never say no photo was attached.';
  if (Array.isArray(params.file_urls) && params.file_urls.length && !images.length) {
    prompt += '\n\nNote: an attachment was included but could not be read as an image here. Say plainly you could not read it; do not invent its contents.';
  }
  if (params.response_json_schema) {
    prompt += `\n\nRespond with ONLY a JSON object matching this JSON schema. No markdown, no code fences, no commentary:\n${JSON.stringify(params.response_json_schema)}`;
  }

  const res = await fetch(LBC_AI_API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ input: prompt, tier: images.length ? 'balanced' : tierForModel(params.model), ...(images.length ? { images, image_base64: images[0].split(',')[1], image_mime: firstMime } : {}) }),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `LBC AI API request failed (${res.status})`);
  }
  let text = typeof data?.text === 'string' ? data.text : '';
  if (images.length && /no (photo|image|picture).{0,30}(attached|provided|shared)|can(?:not|'t) see (the|any|your) (photo|image|picture)|don'?t see (a|any|the) (photo|image)/i.test(text)) {
    try { const alt=await client.integrations.Core.InvokeLLM({prompt, file_urls:params.file_urls}); const altText=typeof alt==='string'?alt:String(alt?.content||''); if(altText && !/no (photo|image)/i.test(altText)) text=altText; else text='I received your photo, but I could not read it clearly this time. Please try sending it again.'; }
    catch { text='I received your photo, but I could not read it clearly this time. Please try sending it again.'; }
  }
  return params.response_json_schema ? parseJsonReply(text) : (citeSources.length && !/\]\(<?https?:\/\//.test(text) ? text + sourcesFooter(citeSources) : text);
}
