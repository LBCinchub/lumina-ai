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

import { hostedLiveSearch, deriveSearchQuery, sourcesPromptBlock, sourcesFooter, currentDateLine, isWeatherQuery, weatherSource, deterministicWeatherAnswer, weatherPlace } from './liveSearch.ts';
import { sanitizeInlineImages } from './attachmentMetadata.ts';
import { lbcApiKey } from './lbcApiKey.ts';
import { invokeOpenAiAgent } from './openAiAgent.ts';
const LBC_AI_API_URL = 'https://lbc-ai-api.vercel.app/v1/chat';

export interface InvokeLbcAiParams {
  prompt: string;
  model?: string;
  add_context_from_internet?: boolean;
  response_json_schema?: Record<string, unknown>;
  file_urls?: string[];
  inline_images?: string[];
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
  // Owner rule: use the LBC API (lbc-ai-api), not Base44 InvokeLLM /
  // integrations. Live search = deterministic weather or hosted search
  // sources, synthesized by the LBC API below. No grounded InvokeLLM.
  let citeSources: any[] = [];
  if (params.add_context_from_internet) {
    const onLiveSearchStatus = (params as any).onLiveSearchStatus;
    const query = deriveSearchQuery(String(params.prompt || ''), (params as any).live_search_query);
    if (isWeatherQuery(query) && !params.response_json_schema) {
      const sources = await weatherSource(query, fetch, (params as any).timezone).catch(() => []);
      if (sources.length) {
        onLiveSearchStatus?.({ requested: true, used: true, degraded: false, provider: 'open-meteo', sources: sources.map(x => x.url) });
        const placeName = weatherPlace(query, (params as any).timezone);
        const extra = query.replace(new RegExp(placeName.replace(/[^a-z ]/gi, ''), 'gi'), '').replace(/\b(weather|forecast|temperature|raining|snowing|windy|humidity|today|current|now|in|for|at|please|cite|sources|with|links|what|is|the|date|and|there|ontario|canada|how|like|outside|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december)\b/gi, '').replace(/[^a-z]/gi, '');
        if (extra.length < 4) return deterministicWeatherAnswer(sources, Date.now(), (params as any).timezone);
        citeSources = sources;
        params = { ...params, add_context_from_internet: false, prompt: String(params.prompt || '') + sourcesPromptBlock(sources, currentDateLine(Date.now(), (params as any).timezone)) };
      }
    }
    if (params.add_context_from_internet) {
      const sources = await hostedLiveSearch(query, fetch, { timezone: (params as any).timezone, skipWeather: true }).catch(() => []);
      if (sources.length) {
        citeSources = sources;
        onLiveSearchStatus?.({ requested: true, used: true, degraded: false, provider: 'hosted_search', sources: sources.map(x => x.url) });
        params = { ...params, add_context_from_internet: false, prompt: String(params.prompt || '') + sourcesPromptBlock(sources, currentDateLine(Date.now(), (params as any).timezone)) };
      } else {
        onLiveSearchStatus?.({ requested: true, used: false, degraded: true, error_code: 'no_citable_sources' });
        params = { ...params, add_context_from_internet: false, prompt: String(params.prompt || '') + '\n\n' + currentDateLine(Date.now(), (params as any).timezone) + '\nNote: live search returned no relevant citable sources. Say so plainly and do not invent current facts or citations.' };
      }
    }
  }
  const key = await lbcApiKey();

  let prompt = String(params.prompt || '');
  // Real vision: fetch attached images (own media host only, SSRF-safe) and
  // send base64 to LBC API like lbcExtensionPlan does — URL-as-text is blind.
  const images: string[] = [...sanitizeInlineImages(params.inline_images)]; let firstMime = images.length ? (images[0].match(/^data:([^;]+);/)?.[1] || 'image/jpeg') : 'image/jpeg';
  for (const u of (Array.isArray(params.file_urls) ? params.file_urls.slice(0, Math.max(0, 3 - images.length)) : [])) {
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
  if (((Array.isArray(params.file_urls) && params.file_urls.length) || (Array.isArray(params.inline_images) && params.inline_images.length)) && !images.length) {
    prompt += '\n\nNote: an attachment was included but could not be read as an image here. Say plainly you could not read it; do not invent its contents.';
  }
  if (params.response_json_schema) {
    prompt += `\n\nRespond with ONLY a JSON object matching this JSON schema. No markdown, no code fences, no commentary:\n${JSON.stringify(params.response_json_schema)}`;
  }

  // Primary: owner's OpenAI LBC Ultra agent (gpt-6.3-astra) when
  // OPENAI_API_KEY secret is set. Any failure falls back to LBC API below.
  try {
    const agentText = await invokeOpenAiAgent(prompt, { images });
    if (agentText.trim() && !(images.length && /(can(?:not|'t) (view|see|look)|no (photo|image|attachment) (attached|provided)|photo was not provided|try uploading (it )?again|don'?t see a (photo|image))/i.test(agentText))) {
      if (citeSources.length && /weather|forecast/i.test(citeSources[0]?.title || '') && !/°\s*C/.test(agentText) && !params.response_json_schema) {
        return deterministicWeatherAnswer(citeSources, Date.now(), (params as any).timezone) + '\n\n' + agentText + (agentText.includes(citeSources[0].url) ? '' : sourcesFooter(citeSources));
      }
      return params.response_json_schema ? parseJsonReply(agentText) : (citeSources.length && !citeSources.some((x:any)=>agentText.includes(x.url)) ? agentText + sourcesFooter(citeSources) : agentText);
    }
  } catch (_) { /* fall back to LBC API */ }
  if (!key) {
    if (citeSources.length && !params.response_json_schema) return citeSources.map((x:any)=>x.snippet).join('\n') + sourcesFooter(citeSources);
    throw new Error('No AI provider configured (set OPENAI_API_KEY or LBC_API_KEY secret in Base44)');
  }
  const DENIAL = /(no|not|n'?t|never|unable|can(?:not|'t)|don'?t have access|haven'?t).{0,40}(photo|image|picture|attachment)|(photo|image|picture|attachment).{0,30}(not (attached|provided|shared)|missing|wasn'?t provided)|can(?:not|'t) (view|look at)|don'?t have a view of|try uploading it again/i;
  const callApi = async (input: string, tier: string, withImages: boolean) => {
    const r = await fetch(LBC_AI_API_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ input, tier, ...(withImages && images.length ? { images, image_base64: images[0].split(',')[1], image_mime: firstMime } : {}) }),
    });
    const d: any = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, text: typeof d?.text === 'string' ? d.text : '', error: d?.error };
  };
  let res: { ok: boolean; status: number; text: string; error?: string };
  try { res = await callApi(prompt, images.length ? 'best' : tierForModel(params.model), true); }
  catch (e) { if (citeSources.length && !params.response_json_schema) return citeSources.map((x:any)=>x.snippet).join('\n') + sourcesFooter(citeSources); throw e; }
  if (!res.ok) {
    if (citeSources.length && !params.response_json_schema) return citeSources.map((x:any)=>x.snippet).join('\n') + sourcesFooter(citeSources);
    throw new Error(res.error || `LBC AI API request failed (${res.status})`);
  }
  let text = res.text;
  if (images.length && (DENIAL.test(text) || !text.trim())) {
    // Hard-test failure: model denied the inline photo — the full chat prompt
    // (history + persona) drowns the image. Retry once with a short dedicated
    // vision prompt on the best tier, image only, no history to contradict it.
    try {
      const userAsk = String((params as any).vision_question || '').trim().slice(0, 500);
      const retry = await callApi(
        `Look at the attached image and describe exactly what you see: subjects, colours, text, layout.${userAsk ? ` The user asked: "${userAsk}" — answer that about the image.` : ''} Never say no photo was attached; it is attached to this request.`,
        'best', true);
      if (retry.ok && retry.text.trim() && !DENIAL.test(retry.text)) text = retry.text;
      else text = 'I received your photo, but I could not read it clearly this time. Please try sending it again.';
    } catch (_) {
      text = 'I received your photo, but I could not read it clearly this time. Please try sending it again.';
    }
  }
  if (citeSources.length && /weather|forecast/i.test(citeSources[0]?.title || '') && !/°\s*C/.test(text)) {
    text = deterministicWeatherAnswer(citeSources, Date.now(), (params as any).timezone) + '\n\n' + text;
  }
  return params.response_json_schema ? parseJsonReply(text) : (citeSources.length && !citeSources.some((x:any)=>text.includes(x.url)) ? text + sourcesFooter(citeSources) : text);
}
