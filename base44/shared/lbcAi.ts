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
// Primary: owner's OpenAI LBC Ultra agent (gpt-6.3-astra,
// agent_6b3054aefc7c81918c9342859091122b) when the OPENAI_API_KEY
// server secret is set (AGENT_ID optionally overrides the id;
// OPENAI_AGENT_ID accepted as alias).
// Fallback: the unified LBC AI API (LBC_API_KEY secret). No secret in
// code or frontend; Base44 InvokeLLM / integration credit is not used.
//
// Live search: deterministic weather or hosted search sources are
// fetched here and handed to whichever provider answers, with citation
// validation on the way out — never a fake "searched" answer.
// Vision: attached images are fetched (own media host only) and sent
// as image input to the agent, or base64 to the LBC API fallback.

import { hostedLiveSearch, deriveSearchQuery, sourcesPromptBlock, sourcesFooter, currentDateLine, isWeatherQuery, weatherSource, deterministicWeatherAnswer, isPureWeatherQuery, stripInternalLeaks } from './liveSearch.ts';
import { sanitizeInlineImages } from './attachmentMetadata.ts';
import { validateCitations } from './citations.ts';
import { lbcApiKey } from './lbcApiKey.ts';
import { invokeOpenAiAgent, openAiVision } from './openAiAgent.ts';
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


// Vision denial: the model claiming it cannot see/receive the attached
// photo. Widened beyond the original pattern (which missed "I don't see
// any photo", "no image was provided", "unable to view images", "please
// upload it again" variants) without flagging real observations such as
// "I can't see any people in the photo".
export function isVisionDenial(text: string): boolean {
  // Normalize curly apostrophes/quotes first: "don’t see any photo" is the
  // same denial as "don't …" and must not slip past the patterns below.
  const raw = String(text || '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
  if (!raw.trim()) return true;
  const PHOTO = '(?:photo|image|picture|attachment)(?: file)?';
  // Advice is not a denial: "upload the photo here to your listing",
  // "share a photo with me on Facebook", "you should send a photo to
  // your insurer", "consider taking a photo for your records" tell the
  // user where a photo should go next — they do not claim the attached
  // photo was not seen. Drop those sentences before the request
  // patterns run, unless the same sentence also explicitly denies
  // seeing/receiving the attachment.
  const EXPLICIT = new RegExp(`\\b(?:can(?:not|'t)|unable|don't|do not|haven't|have not|didn't|did not|never|no)\\b[^.!?]{0,40}\\b(?:see|view|received|receive|got|access|open|process|${PHOTO})\\b|\\b${PHOTO}\\b[^.!?]{0,30}\\b(?:not|missing|wasn't|isn't)\\b`, 'i');
  const ADVICE_DEST = new RegExp(`\\b(?:upload|send|share|attach|post|add)(?:ing)?\\b[^.!?]{0,80}\\b(?:to|with|on|in|for)\\s+(?:your|the|a|an|our|their|his|her)?\\s*(?:\\w+\\s+){0,2}?(?:listing|team|insurer|insurance|claim|customer|client|email|form|post|facebook|instagram|marketplace|website|web ?site|page|profile|group|records?|portfolio|gallery|store|shop|account|channel|thread|conversation with)\\b`, 'i');
  const ADVICE_MODAL = /\b(?:you (?:should|could|might|may want to|can)|i (?:recommend|suggest|advise)|consider|it (?:helps|would help|is a good idea)|a good idea is|try to|make sure to|be sure to|remember to)\b[^.!?]{0,80}\b(?:upload|send|share|attach|post|take|add)(?:ing)?\b[^.!?]{0,40}\b(?:photo|image|picture|attachment|one|it)\b/i;
  const t = raw.split(/(?<=[.!?])\s+/).filter(sentence =>
    !((ADVICE_DEST.test(sentence) || ADVICE_MODAL.test(sentence)) && !EXPLICIT.test(sentence))).join(' ');
  if (!t.trim()) return false;
  return new RegExp(`\\bno ${PHOTO} (?:attached|provided|shared|received|visible)\\b`, 'i').test(t)
    || new RegExp(`\\b(?:don't|do not) have (?:a|any|the|your)? ?${PHOTO}\\b`, 'i').test(t)
    || new RegExp(`\\bnever (?:received|got) (?:a|any|the|your)? ?${PHOTO}\\b`, 'i').test(t)
    // The photo itself is the subject: "the photo is not visible / is
    // missing". Not "in the photo, the licence plate is not visible" and
    // not "the photo shows missing shingles" — those are real observations.
    || new RegExp(`\\b${PHOTO}(?: itself| you (?:sent|attached|shared)| attached)? (?:is|was|seems|appears) (?:not (?:attached|provided|shared|visible|accessible|received)|missing|wasn't (?:provided|attached|received)|isn't (?:visible|accessible|attached))\\b`, 'i').test(t)
    || new RegExp(`\\b${PHOTO} (?:wasn't|isn't|was not|is not) (?:provided|attached|received|visible|accessible)\\b`, 'i').test(t)
    || new RegExp(`\\b(?:can(?:not|'t)|unable to|not able to|don't have (?:a view of|access to)|no access to)\\s+(?:view|see|look at|access|process|open)\\s+(?:the|a|any|your)?\\s*(?:attached\\s+)?${PHOTO}s?\\b`, 'i').test(t)
    || new RegExp(`\\b(?:don't|do not|can't|cannot) see (?:a|an|any|the|your) (?:attached )?${PHOTO}\\b`, 'i').test(t)
    || new RegExp(`\\b(?:haven't|have not|didn't|did not) (?:received|got|get) (?:a|any|the|your)? ?${PHOTO}\\b`, 'i').test(t)
    || new RegExp(`\\b(?:no|not an?) ${PHOTO} (?:was|has been|is) (?:attached|provided|shared|received|visible)\\b`, 'i').test(t)
    // Missed-denial forms: nothing arrived / loaded / is supported.
    || new RegExp(`\\b(?:no|not an?|the|that|your) ${PHOTO} (?:came through|did(?:n't| not) come through|failed to load|did(?:n't| not) load|is(?:n't| not) (?:showing|loading|coming through)|is blank on my end)\\b`, 'i').test(t)
    || new RegExp(`\\b${PHOTO} (?:did(?:n't| not)|has(?:n't| not)) (?:come through|load|arrive)\\b`, 'i').test(t)
    || /\b(?:nothing|no\s+(?:photo|image|picture|attachment|file))\s+(?:was\s+)?attached\b/i.test(t)
    || /\byou (?:did(?:n't| not)|haven't|have not) attach(?:ed)? (?:anything|a|an|the|any)\b/i.test(t)
    || new RegExp(`\\bthere (?:is|was) no ${PHOTO} (?:in|attached to|with) (?:this|your|the) (?:chat|message|conversation)\\b`, 'i').test(t)
    || new RegExp(`\\bi (?:only|just) see text\\b[^.!?]{0,30}\\bno ${PHOTO}\\b`, 'i').test(t)
    || /\ball i (?:can )?see is (?:a )?(?:broken image|blank|an? error)\b/i.test(t)
    || /\b(?:images?|photos?|attachments?) (?:are|is) not (?:supported|something i can (?:view|see|process))\b/i.test(t)
    || /\b(?:this chat|i) (?:does not|do not|doesn't|don't) support (?:images?|photos?|attachments?)\b/i.test(t)
    || /\bi (?:do not|don't) have (?:vision|image) (?:capabilit\w+|support|access)\b/i.test(t)
    || /\b(?:my )?vision (?:is )?(?:not available|unavailable|isn't available)\b/i.test(t)
    || new RegExp(`\\bwithout (?:seeing|viewing) (?:the|a|your) ${PHOTO}\\b[^.!?]{0,40}\\b(?:can(?:not|'t)|unable)\\b`, 'i').test(t)
    || new RegExp(`\\bi (?:would )?need to (?:see|view) (?:the|a|your) ${PHOTO} (?:to|before)\\b`, 'i').test(t)
    || new RegExp(`\\bcan(?:not|'t) access (?:the|a|your) (?:file|${PHOTO})\\b`, 'i').test(t)
    // Asking for the photo (again / to me / here / so I can look) is a
    // denial; telling the user to share it with their team, on Facebook,
    // or to upload it to a listing is advice, not a denial (filtered above).
    || new RegExp(`\\b(?:please|try) (?:re-?)?(?:upload|send|share|attach)(?:ing)? (?:it|the ${PHOTO}|a ${PHOTO}|your ${PHOTO})? ?(?:again|here|with me|to me)\\b`, 'i').test(t)
    || new RegExp(`\\bplease (?:upload|send|share|attach) (?:it|the ${PHOTO}|a ${PHOTO}|your ${PHOTO}) so (?:i|we) can\\b`, 'i').test(t)
    || new RegExp(`\\bplease (?:upload|attach|send) (?:it|the ${PHOTO}|a ${PHOTO}|your ${PHOTO})\\s*[.!]`, 'i').test(t)
    || new RegExp(`\\bplease share (?:a|an) ${PHOTO}\\s*[.!]`, 'i').test(t)
    || new RegExp(`\\bplease (?:upload|send|attach) (?:a|an|the|your) ${PHOTO}(?: of (?:(?!\\s+(?:to|with)\\s)[^.!]){0,40})?\\s*(?:[.!]|so (?:i|we) can\\b|$)`, 'i').test(t)
    || new RegExp(`\\bplease (?:upload|send|share|attach|provide) (?:one|it|the ${PHOTO}|a ${PHOTO}) so (?:i|we) can (?:see|view|look)\\b`, 'i').test(t)
    || new RegExp(`\\bplease provide (?:the|a|your) ${PHOTO}\\s*[.!?]`, 'i').test(t)
    || new RegExp(`\\b(?:could|can|would) you (?:please )?(?:upload|send|share|attach) (?:the|a|your|it|one)(?: ${PHOTO})?(?: with me| to me| here)?\\s*\\?`, 'i').test(t)
    || new RegExp(`\\bi need you to (?:upload|send|share|attach) (?:the|a|your) ${PHOTO}\\b`, 'i').test(t)
    || /\bas (?:a|an) (?:text|language)[- ]?(?:based )?(?:model|ai)\b.{0,60}\b(?:can't|cannot|unable|don't)\b/i.test(t);
}
// Cap total fetched-image bytes handed to the vision model (inline images
// already count against it), so file_urls cannot balloon the payload.
export const MAX_VISION_TOTAL_BYTES = 4_500_000;
export async function readCappedBytes(res: any, cap: number): Promise<Uint8Array | null> {
  const reader = res?.body?.getReader?.();
  if (!reader) {
    const buf = new Uint8Array(await res.arrayBuffer());
    return buf.length && buf.length <= cap ? buf : null;
  }
  const chunks: Uint8Array[] = []; let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > cap) { try { await reader.cancel(); } catch { /* capped */ } return null; }
    chunks.push(value);
  }
  if (!total) return null;
  const out = new Uint8Array(total); let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}

/**
 * InvokeLLM-compatible call.
 * @param client Base44 client (or asServiceRole) — used only for the
 *               no-secret fallback to Base44 InvokeLLM.
 * @param params Same shape as Core.InvokeLLM params.
 * @returns String reply, or parsed object when response_json_schema is set.
 */
// Overall deadline for one photo turn: agent + denial retry + LBC full +
// compact retry share this budget instead of stacking their individual
// caps (40+30+45+30s) past the chat function call's lifetime.
export const VISION_OVERALL_DEADLINE_MS = 95000;
// Timeout for one stage given time left and time reserved for later
// stages; 0 = skip the stage (not enough budget to be worth starting).
export function stageTimeout(capMs: number, remainingMs: number, reserveMs = 0): number {
  const available = remainingMs - reserveMs;
  return available < 3000 ? 0 : Math.min(capMs, available);
}

export async function invokeLbcAi(client: any, params: InvokeLbcAiParams): Promise<any> {
  const startedAt = Date.now();
  // Owner rule: use the LBC API (lbc-ai-api), not Base44 InvokeLLM /
  // integrations. Live search = deterministic weather or hosted search
  // sources, synthesized by the LBC API below. No grounded InvokeLLM.
  let citeSources: any[] = [];
  // A search was attempted even when it found nothing citable: invented
  // citations must still be stripped (zero-source validation), and JSON
  // "sources" must be replaced with the real (possibly empty) list so a
  // model-invented source is never legitimized downstream (deepSearch).
  let searchAttempted = false;
  if (params.add_context_from_internet) {
    searchAttempted = true;
    const onLiveSearchStatus = (params as any).onLiveSearchStatus;
    const query = deriveSearchQuery(String(params.prompt || ''), (params as any).live_search_query);
    if (isWeatherQuery(query) && !params.response_json_schema) {
      const sources = await weatherSource(query, fetch, (params as any).timezone).catch(() => []);
      if (sources.length) {
        onLiveSearchStatus?.({ requested: true, used: true, degraded: false, provider: 'open-meteo', sources: sources.map(x => x.url) });
        // Pure weather asks — including "check online whats the weather
        // in toronto today and for next week" — answer deterministically
        // from the fetched Open-Meteo source (weekly rows included),
        // with citations and no model call. Extra topics fall through
        // to the model with the same source as citable context.
        if (isPureWeatherQuery(query, (params as any).timezone)) { (params as any).onProviderStatus?.({ provider: 'deterministic' }); return deterministicWeatherAnswer(sources, Date.now(), (params as any).timezone); }
        citeSources = sources;
        params = { ...params, add_context_from_internet: false, prompt: String(params.prompt || '') + sourcesPromptBlock(sources, currentDateLine(Date.now(), (params as any).timezone)) };
      }
    }
    if (params.add_context_from_internet) {
      let searchProvider = 'hosted_search';
      // Bound total search latency (OpenAI + scraper fallback) by the
      // turn deadline, reserving time for synthesis/vision stages.
      // Photo turns: 95s deadline, reserve 60s. Text/JSON (deepSearch
      // sub-questions included): 150s, reserve 75s for the model call.
      // Caller may tighten via search_budget_ms.
      const hasAttachment = Boolean((Array.isArray(params.file_urls) && params.file_urls.length) ||
        (Array.isArray(params.inline_images) && params.inline_images.length));
      const turnMs = Number((params as any).overall_timeout_ms) > 0
        ? Number((params as any).overall_timeout_ms)
        : hasAttachment ? VISION_OVERALL_DEADLINE_MS : 150000;
      const reserveMs = hasAttachment ? 60000 : 75000;
      const searchBudgetMs = Math.max(5000, Math.min(
        Number((params as any).search_budget_ms) > 0 ? Number((params as any).search_budget_ms) : 35000,
        startedAt + turnMs - Date.now() - reserveMs));
      // hostedLiveSearch reports a structured outcome (Move 1): the
      // specific failure code (openai_search_timeout,
      // search_providers_blocked, ...) lands in live_search.error_code
      // instead of the generic 'no_citable_sources', so a live failure
      // says which stage died. The user-facing note stays generic.
      let searchOutcome: { failureCode?: string } | undefined;
      const sources = await hostedLiveSearch(query, fetch, { timezone: (params as any).timezone, skipWeather: true, budgetMs: searchBudgetMs, onProvider: (p: string) => { searchProvider = p; }, onSearchOutcome: (o) => { searchOutcome = o; } }).catch(() => []);
      if (sources.length) {
        citeSources = sources;
        onLiveSearchStatus?.({ requested: true, used: true, degraded: false, provider: searchProvider, sources: sources.map(x => x.url) });
        params = { ...params, add_context_from_internet: false, prompt: String(params.prompt || '') + sourcesPromptBlock(sources, currentDateLine(Date.now(), (params as any).timezone)) };
      } else {
        onLiveSearchStatus?.({ requested: true, used: false, degraded: true, error_code: searchOutcome?.failureCode || 'no_citable_sources' });
        params = { ...params, add_context_from_internet: false, prompt: String(params.prompt || '') + '\n\n' + currentDateLine(Date.now(), (params as any).timezone) + '\nNote: live search returned no relevant citable sources. Say so plainly and do not invent current facts or citations.' };
      }
    }
  }
  const key = await lbcApiKey();

  let prompt = String(params.prompt || '');
  // Real vision: fetch attached images (own media host only, SSRF-safe) and
  // send base64 to LBC API like lbcExtensionPlan does — URL-as-text is blind.
  const images: string[] = [...sanitizeInlineImages(params.inline_images)]; let firstMime = images.length ? (images[0].match(/^data:([^;]+);/)?.[1] || 'image/jpeg') : 'image/jpeg';
  let visionBytes = images.reduce((n, d) => n + Math.floor((d.split(',')[1]?.length || 0) * 0.75), 0);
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
      const remaining = MAX_VISION_TOTAL_BYTES - visionBytes;
      if (remaining <= 0 || declared > remaining) continue;
      const buf = await readCappedBytes(r, remaining);
      if (!buf) continue;
      visionBytes += buf.length;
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

  // Shared post-processing for BOTH providers, so the OpenAI agent path
  // can never bypass what the LBC API path enforces: deterministic
  // weather temperatures, vision diagnostics, citation validation
  // (invented links stripped, incl. zero-source searches), JSON source
  // replacement for research, and the sources footer.
  let denialRetry = false;
  let providerUsed = 'none'; // 'agent' | 'lbc' | 'deterministic' | 'search' | 'none' — diagnostics only, no secrets
  // Which provider actually read the photo (diagnostics only, no secrets):
  // surfaced in the chat response `vision` field so a live failure says
  // where it died instead of only "Something went wrong".
  let visionProvider: string | null = null;
  let visionError: string | null = null;
  // Per-stage vision outcomes (stage/provider/outcome/error code/http
  // status/elapsed only — no image data, no prompt, no secrets), so one
  // live photo attempt identifies the exact failing stage instead of
  // the final stage overwriting every earlier error_code. Surfaced in
  // the chat response `vision` object and logged server-side.
  const visionStages: Array<Record<string, unknown>> = [];
  const recordStage = (stage: string, provider: string, outcome: string, started: number, errorCode?: string | null, httpStatus?: number) => {
    if (!images.length) return;
    visionStages.push({
      stage, provider, outcome,
      ...(errorCode ? { error_code: errorCode } : {}),
      ...(httpStatus ? { http_status: httpStatus } : {}),
      elapsed_ms: Math.max(0, Date.now() - started),
    });
  };
  const overallMs = Number((params as any).overall_timeout_ms) > 0
    ? Number((params as any).overall_timeout_ms)
    : images.length ? VISION_OVERALL_DEADLINE_MS : 150000;
  const remainingMs = () => startedAt + overallMs - Date.now();
  const COULD_NOT_READ = 'I received your photo, but I could not read it clearly this time. Please try sending it again.';
  const finalize = (rawText: string): any => {
    let text = rawText;
    if (citeSources.length && /weather|forecast/i.test(citeSources[0]?.title || '') && !/°\s*C/.test(text) && !params.response_json_schema) {
      text = deterministicWeatherAnswer(citeSources, Date.now(), (params as any).timezone) + '\n\n' + text;
    }
    if (images.length) { try { console.info('[vision] stages', JSON.stringify(visionStages)); } catch { /* logging only */ } }
    (params as any).onVisionStatus?.({ vision_used: images.length > 0, images: images.length, denial_retry: denialRetry, ...(images.length ? { provider: visionProvider, error_code: visionError, stages: visionStages } : {}) });
    (params as any).onProviderStatus?.({ provider: providerUsed });
    if (searchAttempted && !params.response_json_schema) text = validateCitations(text, citeSources);
    if (params.response_json_schema) {
      const parsed: any = parseJsonReply(text);
      // JSON research answers may only cite sources actually fetched —
      // including when none were fetched (empty list, never invented).
      if (searchAttempted && parsed && typeof parsed === 'object') {
        const scrub = (v: any): any => typeof v === 'string' ? validateCitations(v, citeSources)
          : Array.isArray(v) ? v.map(scrub)
          : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, val]) => [k, k === 'sources' ? val : scrub(val)]))
          : v;
        const cleaned = scrub(parsed);
        cleaned.sources = citeSources.map((x: any) => ({ title: x.title, url: x.url }));
        return cleaned;
      }
      return parsed;
    }
    text = stripInternalLeaks(text);
    return citeSources.length && !citeSources.some((x:any)=>text.includes(x.url)) ? text + sourcesFooter(citeSources) : text;
  };
  const visionRetryPrompt = () => {
    const userAsk = String((params as any).vision_question || '').trim().slice(0, 500);
    return `Look at the attached image and describe exactly what you see: subjects, colours, text, layout.${userAsk ? ` The user asked: "${userAsk}" — answer that about the image.` : ''} Never say no photo was attached; it is attached to this request.`;
  };

  // Primary: owner's OpenAI LBC Ultra agent (gpt-6.3-astra) when the
  // OPENAI_API_KEY server secret is set. Chat, research synthesis and
  // vision all come through invokeLbcAi, so all of them use the agent
  // first; any failure (incl. a vision denial that survives one short
  // dedicated retry) falls back to the LBC API below.
  let agentDeniedVision = false;
  const agentStageStarted = Date.now();
  try {
    // Stages share the overall deadline, reserving time for later
    // stages, or the platform kills the turn and the user only sees
    // "Something went wrong". A caller-set agent_timeout_ms (PR #78)
    // caps the agent stage but never extends past the deadline budget;
    // the vision-denial retry likewise gets an explicit bounded timeout
    // instead of invokeOpenAiAgent's 60s default. Photo caps were
    // rebalanced (agent 35s, denial retry 15s) to leave room for the
    // direct OpenAI vision stage below inside the same 95s deadline.
    const agentCapMs = Number((params as any).agent_timeout_ms) > 0
      ? Number((params as any).agent_timeout_ms)
      : (images.length ? 35000 : 60000);
    const agentTimeout = stageTimeout(agentCapMs, remainingMs(), images.length ? 35000 : 0);
    if (!agentTimeout) { recordStage('agent', 'openai_agent', 'skipped', Date.now(), 'deadline_exceeded'); throw new Error('overall deadline: agent stage skipped'); }
    const agentStarted = Date.now();
    const agentText = await invokeOpenAiAgent(prompt, { images, timeoutMs: agentTimeout });
    if (agentText.trim() && !(images.length && isVisionDenial(agentText))) { recordStage('agent', 'openai_agent', 'ok', agentStarted); visionProvider = 'agent'; providerUsed = 'agent'; visionError = null; return finalize(agentText); }
    recordStage('agent', 'openai_agent', agentText.trim() ? 'denied' : 'empty', agentStarted, agentText.trim() ? 'vision_denied' : 'empty_reply');
    if (images.length && agentText.trim()) {
      agentDeniedVision = true;
      visionError = 'vision_denied';
      const retryTimeout = stageTimeout(Math.min(15000, agentCapMs), remainingMs(), 30000);
      if (retryTimeout) {
        denialRetry = true;
        const retryStarted = Date.now();
        let retryFailed = false;
        const retryText = await invokeOpenAiAgent(visionRetryPrompt(), { images, timeoutMs: retryTimeout })
          .catch((e: any) => { retryFailed = true; recordStage('agent_denial_retry', 'openai_agent', 'failed', retryStarted, String(e?.code || 'agent_failed'), Number(e?.status) || undefined); return ''; });
        if (retryText.trim() && !isVisionDenial(retryText)) { recordStage('agent_denial_retry', 'openai_agent', 'ok', retryStarted); visionProvider = 'agent'; providerUsed = 'agent'; visionError = null; return finalize(retryText); }
        if (retryText.trim()) recordStage('agent_denial_retry', 'openai_agent', 'denied', retryStarted, 'vision_denied');
        else if (!retryFailed) recordStage('agent_denial_retry', 'openai_agent', 'empty', retryStarted, 'empty_reply');
      } else {
        recordStage('agent_denial_retry', 'openai_agent', 'skipped', Date.now(), 'deadline_exceeded');
      }
    }
  } catch (e: any) {
    if (images.length) {
      // Preserve the agent stage's own code; later stages append their
      // outcomes instead of erasing this one (see visionStages).
      if (!visionStages.some(st => st.stage === 'agent')) {
        recordStage('agent', 'openai_agent', 'failed', agentStageStarted, String(e?.code || 'agent_failed'), Number(e?.status) || undefined);
      }
      visionError = visionStages.some(st => st.stage === 'agent' && st.outcome === 'skipped')
        ? 'deadline_exceeded'
        : String(e?.code || 'agent_failed');
    }
    /* fall through to direct OpenAI vision, then the LBC API */
  }
  // Direct OpenAI vision (Responses input_image, same key/model): the
  // agent session layer is one of the two upstreams that failed live,
  // so bypass it before spending time on the LBC API. Bounded, one
  // attempt, honest fallthrough on denial/failure.
  if (images.length) {
    const directTimeout = stageTimeout(25000, remainingMs(), 18000);
    if (!directTimeout) {
      recordStage('openai_direct', 'openai', 'skipped', Date.now(), 'deadline_exceeded');
    } else {
      const directStarted = Date.now();
      try {
        const directText = await openAiVision(prompt, images, { timeoutMs: directTimeout, env: (params as any).openai_env, fetchFn: (params as any).openai_fetch });
        if (directText.trim() && !isVisionDenial(directText)) {
          recordStage('openai_direct', 'openai', 'ok', directStarted);
          visionProvider = 'openai_direct'; providerUsed = 'openai_direct'; visionError = null;
          return finalize(directText);
        }
        recordStage('openai_direct', 'openai', directText.trim() ? 'denied' : 'empty', directStarted, directText.trim() ? 'vision_denied' : 'empty_reply');
        visionError = directText.trim() ? 'vision_denied' : 'openai_vision_empty';
      } catch (e: any) {
        recordStage('openai_direct', 'openai', 'failed', directStarted, String(e?.code || 'openai_vision_failed'), Number(e?.status) || undefined);
        visionError = String(e?.code || 'openai_vision_failed');
      }
    }
  }
  if (!key) {
    if (images.length && !params.response_json_schema) { visionProvider = 'none'; providerUsed = 'none'; if (!visionError) visionError = 'vision_denied_no_fallback'; return finalize(COULD_NOT_READ); }
    if (citeSources.length && !params.response_json_schema) { providerUsed = 'search'; if (images.length && !visionProvider) visionProvider = 'none'; return finalize(citeSources.map((x:any)=>x.snippet).join('\n')); }
    throw new Error('No AI provider configured (set OPENAI_API_KEY or LBC_API_KEY secret in Base44)');
  }
  // mode 'full': every image in `images` plus the first duplicated as
  // image_base64 (the shape the API has always been sent). mode 'compact':
  // first image only, image_base64 only, no duplication — the retry shape
  // when the full payload (huge chat prompt + duplicated base64) is what
  // timed out / was rejected upstream. Every call is time-bounded; an
  // unbounded fetch here hung the whole chat turn into a platform 500.
  const callApi = async (input: string, tier: string, mode: 'full' | 'compact' | 'none', timeoutMs = 45000) => {
    const r = await fetch(LBC_AI_API_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({ input, tier, ...(mode === 'full' && images.length ? { images, image_base64: images[0].split(',')[1], image_mime: firstMime } : mode === 'compact' && images.length ? { image_base64: images[0].split(',')[1], image_mime: firstMime } : {}) }),
    });
    const d: any = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, text: typeof d?.text === 'string' ? d.text : '', error: d?.error };
  };
  // Compact vision retry: short dedicated prompt, first photo only,
  // balanced tier (the extension planner's proven screenshot shape).
  // Returns usable text or '' — never throws.
  const compactVisionRetry = async (): Promise<string> => {
    denialRetry = true;
    const compactTimeout = stageTimeout(20000, remainingMs());
    if (!compactTimeout) { recordStage('lbc_compact', 'lbc_api', 'skipped', Date.now(), 'deadline_exceeded'); visionError = 'deadline_exceeded'; return ''; }
    const compactStarted = Date.now();
    try {
      const retry = await callApi(visionRetryPrompt(), 'balanced', 'compact', compactTimeout);
      if (retry.ok && retry.text.trim() && !isVisionDenial(retry.text)) { recordStage('lbc_compact', 'lbc_api', 'ok', compactStarted); visionProvider = 'lbc_compact'; providerUsed = 'lbc'; visionError = null; return retry.text; }
      const compactOutcome = !retry.ok ? 'failed' : retry.text.trim() ? 'denied' : 'empty';
      visionError = compactOutcome === 'denied' ? 'vision_denied'
        : compactOutcome === 'empty' ? 'lbc_compact_empty'
        : `lbc_compact_http_${retry.status}`;
      recordStage('lbc_compact', 'lbc_api', compactOutcome, compactStarted, visionError, retry.ok ? undefined : retry.status);
    } catch (e: any) { visionError = 'lbc_compact_failed'; recordStage('lbc_compact', 'lbc_api', 'failed', compactStarted, visionError); }
    return '';
  };
  let res: { ok: boolean; status: number; text: string; error?: string } | null = null;
  // Reserve compact-retry time on photo turns; if the budget is nearly
  // gone, skip the full-payload call and go straight to compact/honest.
  const fullTimeout = stageTimeout(images.length ? 30000 : 45000, remainingMs(), images.length ? 12000 : 0);
  const fullStarted = Date.now();
  try {
    if (fullTimeout) res = await callApi(prompt, images.length ? 'best' : tierForModel(params.model), images.length ? 'full' : 'none', fullTimeout);
    else if (images.length) { visionError = 'deadline_exceeded'; recordStage('lbc_full', 'lbc_api', 'skipped', fullStarted, 'deadline_exceeded'); }
    else throw new Error('overall deadline exceeded');
  }
  catch (e) {
    if (images.length) recordStage('lbc_full', 'lbc_api', 'failed', fullStarted, 'lbc_failed');
    if (citeSources.length && !params.response_json_schema) { providerUsed = 'search'; if (images.length && !visionProvider) visionProvider = 'none'; return finalize(citeSources.map((x:any)=>x.snippet).join('\n')); }
    if (!images.length || params.response_json_schema) throw e;
    visionError = 'lbc_failed';
  }
  if (!res || !res.ok || !res.text.trim()) {
    if (citeSources.length && !params.response_json_schema) { providerUsed = 'search'; if (images.length && !visionProvider) visionProvider = 'none'; return finalize(citeSources.map((x:any)=>x.snippet).join('\n')); }
    if (!images.length || params.response_json_schema) {
      throw new Error(res?.error || `LBC AI API request failed (${res?.status || 'no response'})`);
    }
    // Photo turn, full-payload call failed/empty: one compact retry, then
    // an honest could-not-read reply — never a thrown 500 ("Something
    // went wrong") for a photo the user can simply resend.
    if (res && !res.ok) visionError = `lbc_http_${res.status}`;
    else if (res) visionError = 'lbc_empty_reply';
    if (res) recordStage('lbc_full', 'lbc_api', res.ok ? 'empty' : 'failed', fullStarted, visionError, res.ok ? undefined : res.status);
    const compact = await compactVisionRetry();
    if (compact) return finalize(compact);
    visionProvider = 'none'; providerUsed = 'none';
    return finalize(COULD_NOT_READ);
  }
  let text = res.text;
  if (images.length) {
    visionProvider = 'lbc';
    const denied = isVisionDenial(text);
    recordStage('lbc_full', 'lbc_api', denied ? 'denied' : 'ok', fullStarted, denied ? 'vision_denied' : null);
    if (!denied) visionError = null;
  }
  if (images.length && isVisionDenial(text)) {
    // Hard-test failure: model denied the inline photo — the full chat prompt
    // (history + persona) drowns the image. Retry once compact: short
    // dedicated vision prompt, first photo only, no history to contradict it.
    const compact = await compactVisionRetry();
    text = compact || COULD_NOT_READ;
    if (!compact) visionProvider = 'none';
  }
  providerUsed = visionProvider === 'none' ? 'none' : 'lbc';
  return finalize(text);
}
