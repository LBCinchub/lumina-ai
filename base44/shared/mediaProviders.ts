// Voice/video provider layer — server-side only (Base44 backend functions).
//
// Audit summary (2026-12-26, see docs/voice-video-providers.md):
// - Brain: GPT-6.3 Astra agent (openAiAgent.ts) is text/image/audio-in,
//   text-out. It does NOT generate speech or video.
// - TTS today: LBC AI API POST /v1/tts (gpt-4o-mini-tts) via lbcVoice,
//   browser speechSynthesis as last resort in src/lib/lbcVoice.js.
//   All OpenAI Speech API models shut down 2027-01-06; the named
//   replacement (gpt-realtime-2.1-mini) is Realtime-only and cannot run
//   on /v1/audio/speech, so that migration is a separate project.
// - STT today: browser SpeechRecognition only (src/hooks/useSpeechInput.js);
//   no server transcription existed. transcribeAudio below adds it via
//   OpenAI gpt-transcribe (current file-transcription model).
// - Video today: fal.ai Veo 3.1 via LBC AI API POST /v1/video
//   (videoJobs.ts). OpenAI Sora 2 / Videos API shut down 2026-09-24 with
//   no replacement, so there is no OpenAI video fallback to add.
//
// Secrets are read server-side only (Base44 secrets vault first, Deno.env
// fallback — same pattern as lbcApiKey.ts/openAiAgent.ts) and are never
// returned to callers. Every function takes injectable env/fetch for tests.

export const TTS_VOICES = ['nova', 'coral', 'shimmer', 'onyx', 'echo', 'ash', 'alloy', 'ballad', 'fable', 'sage', 'verse'];
export const DEFAULT_TTS_MODEL = 'gpt-4o-mini-tts'; // deprecated, shuts down 2027-01-06
export const DEFAULT_STT_MODEL = 'gpt-transcribe';
export const MAX_TTS_CHARS = 2000;
export const MAX_STT_BYTES = 10 * 1024 * 1024; // well under OpenAI's 25 MB file cap
export const STT_FORMATS: Record<string, string> = {
  webm: 'audio/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4',
  wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac', mpeg: 'audio/mpeg', mpga: 'audio/mpeg',
};

// Owner may paste a secret with surrounding quotes/spaces (same handling
// PR #78 adds for AGENT_ID) — strip them so a quoted key does not
// silently 401 and mask as "provider down".
export function cleanSecretValue(value: unknown): string {
  return String(value || '').trim().replace(/^["']+|["']+$/g, '').trim();
}

async function secret(name: string, env?: Record<string, string>): Promise<string> {
  if (env && name in env) return cleanSecretValue(env[name]);
  try { const r: any = await import('base44:runtime'); const v = r?.secrets?.get?.(name); if (v) return cleanSecretValue(v); } catch (_) { /* env fallback */ }
  try { return cleanSecretValue((globalThis as any).Deno?.env?.get?.(name) || ''); } catch { return ''; }
}

// TTS timeout budget: primary + fallback share ONE deadline. Stacking
// 60s LBC + 60s OpenAI would hold the function (and the call screen)
// for up to 120s; instead LBC gets 20s and OpenAI gets whatever is
// left of 55s (full 55s when there is no LBC key to try first).
export const TTS_TOTAL_BUDGET_MS = 55000;
export const TTS_LBC_BUDGET_MS = 20000;
export function ttsTimeouts(opts: { hasLbcKey?: boolean; elapsedMs?: number } = {}) {
  const elapsed = Math.max(0, Number(opts.elapsedMs) || 0);
  return {
    lbcMs: opts.hasLbcKey ? TTS_LBC_BUDGET_MS : 0,
    openAiMs: Math.max(5000, TTS_TOTAL_BUDGET_MS - elapsed),
    totalMs: TTS_TOTAL_BUDGET_MS,
  };
}

export function cleanVoice(voice: unknown): string {
  return TTS_VOICES.includes(String(voice || '')) ? String(voice) : 'nova';
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Direct OpenAI Speech API fallback for lbcVoice when the LBC AI API is
// missing/down. Same voice ids and mp3 output as the LBC path, so the
// frontend contract ({audio_base64, format, voice}) is unchanged.
// Throws with .status set; never includes the key or upstream body verbatim.
export async function synthesizeSpeechOpenAi(
  input: { text?: unknown; voice?: unknown },
  opts: any = {},
): Promise<{ audio_base64: string; format: string; voice: string; model: string; provider: string }> {
  const text = String(input?.text || '').trim().slice(0, MAX_TTS_CHARS);
  if (!text) { const e: any = new Error('Nothing to say.'); e.status = 400; throw e; }
  const key = opts.key ?? await secret('OPENAI_API_KEY', opts.env);
  if (!key) { const e: any = new Error('OPENAI_API_KEY not configured'); e.status = 503; e.code = 'openai_not_configured'; throw e; }
  const model = String(opts.model || await secret('OPENAI_TTS_MODEL', opts.env) || DEFAULT_TTS_MODEL).trim() || DEFAULT_TTS_MODEL;
  const voice = cleanVoice(input?.voice);
  const fetchFn = opts.fetchFn || fetch;
  const res = await fetchFn('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, voice, input: text, response_format: 'mp3' }),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 30000),
  });
  if (!res.ok) { const e: any = new Error(`OpenAI speech failed (${res.status})`); e.status = res.status; throw e; }
  const buf = new Uint8Array(await res.arrayBuffer());
  if (!buf.length || buf.length > 16 * 1024 * 1024) { const e: any = new Error('OpenAI speech returned invalid audio'); e.status = 502; throw e; }
  return { audio_base64: bytesToBase64(buf), format: 'mp3', voice, model, provider: 'openai' };
}

// Server speech-to-text via OpenAI gpt-transcribe (POST
// /v1/audio/transcriptions, multipart). Input is base64 from the client
// (e.g. a MediaRecorder clip) so no file storage is involved; size and
// format are capped/allowlisted before anything leaves the server.
export async function transcribeAudioOpenAi(
  input: { audio_base64?: unknown; format?: unknown },
  opts: any = {},
): Promise<{ text: string; model: string; provider: string }> {
  const format = String(input?.format || '').toLowerCase().replace(/^\./, '');
  const mime = STT_FORMATS[format];
  if (!mime) { const e: any = new Error(`Unsupported audio format: ${format || '(none)'}`); e.status = 400; throw e; }
  const b64 = String(input?.audio_base64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!b64 || b64.length > Math.ceil(MAX_STT_BYTES * 4 / 3) + 4) {
    const e: any = new Error(b64 ? 'Audio clip too large.' : 'No audio provided.'); e.status = b64 ? 413 : 400; throw e;
  }
  let bytes: Uint8Array;
  try { bytes = base64ToBytes(b64); } catch { const e: any = new Error('Audio is not valid base64.'); e.status = 400; throw e; }
  if (!bytes.length || bytes.length > MAX_STT_BYTES) { const e: any = new Error('Audio clip too large.'); e.status = 413; throw e; }
  const key = opts.key ?? await secret('OPENAI_API_KEY', opts.env);
  if (!key) { const e: any = new Error('OPENAI_API_KEY not configured'); e.status = 503; e.code = 'openai_not_configured'; throw e; }
  const model = String(opts.model || await secret('OPENAI_STT_MODEL', opts.env) || DEFAULT_STT_MODEL).trim() || DEFAULT_STT_MODEL;
  const form = new FormData();
  form.append('file', new Blob([bytes as any], { type: mime }), `audio.${format}`);
  form.append('model', model);
  form.append('response_format', 'json');
  const fetchFn = opts.fetchFn || fetch;
  const res = await fetchFn('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
    body: form,
    signal: AbortSignal.timeout(opts.timeoutMs ?? 60000),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || typeof data?.text !== 'string') {
    const e: any = new Error(`OpenAI transcription failed (${res.status})`); e.status = res.ok ? 502 : res.status; throw e;
  }
  return { text: data.text.trim(), model, provider: 'openai' };
}

// Classify a fal.ai failure surfaced through the LBC AI API so the owner
// gets the exact fix instead of a generic "video failed". Labels and
// wording coordinate with PR #76 (videoJobs fal-401 split) and the
// existing error_code values in videoJobView — do not invent parallel
// names. Two different 401s must not be conflated (PR #76):
//  - "Cannot access application fal-ai/..." = key accepted, that model
//    not enabled for it -> alternate fal models may work (videoJobs
//    already falls back); label fal_model_access.
//  - Plain 401/403 = a key was rejected (Base44 LBC_API_KEY mismatch
//    with Vercel, or invalid FAL_KEY there); label video_auth_failed.
// The fal key lives in the lbc-ai-api deployment (Vercel Production) as
// FAL_KEY, NOT in this repo/Base44; missing there -> 503 here.
export function classifyFalBlocker(status: number, detail: unknown = ''): { code: string; action: string; retryable: boolean } {
  const d = String(detail || '').toLowerCase();
  if (status === 503 || d.includes('video_not_configured') || d.includes('fal_not_configured'))
    return { code: 'fal_not_configured', retryable: false, action: 'Add FAL_KEY to the lbc-ai-api project in Vercel (Production) and redeploy. It does not belong in Base44 or this repo.' };
  if (status === 402 || /insufficient|balance|credit|payment required|exhausted/.test(d))
    return { code: 'fal_balance', retryable: false, action: 'fal.ai has no balance for API video generation. Free dashboard generations do not cover API calls — add credits at fal.ai, then tap Try Again.' };
  if (/cannot access application|no access to|not enabled|model[^.]*?(not found|unavailable|not available)/.test(d))
    return { code: 'fal_model_access', retryable: false, action: 'The fal key was accepted but that model is not enabled for it. Alternate fal models are tried automatically; if all fail, enable the model for the key/account at fal.ai.' };
  if (status === 401 || status === 403 || /unauthorized|invalid.*key|authentication/.test(d))
    return { code: 'video_auth_failed', retryable: false, action: 'A key was rejected; other fal models cannot fix that with the same key. Owner checks in order: 1) Base44 LBC_API_KEY exactly matches the Vercel lbc-ai-api auth value; 2) FAL_KEY in Vercel lbc-ai-api is set for Production (not only Preview), is a current fal.ai API key from the account that has balance, pasted with no quotes or spaces — if unsure, create a new fal key and replace it; 3) redeploy lbc-ai-api after any env change (existing deployments keep the old values), then tap Try Again. Note: OPENAI_API_KEY in Base44 powers chat only — OpenAI shut down Sora/the Videos API on 2026-09-24 with no replacement, so it cannot generate video.' };
  if (status === 404)
    return { code: 'fal_model_not_found', retryable: false, action: 'fal endpoint id not found. Verify the model id in lbc-ai-api against fal.ai/models (e.g. fal-ai/veo3.1/lite).' };
  if (status === 422)
    return { code: 'fal_input_invalid', retryable: false, action: 'fal rejected the input schema (duration/aspect/resolution). Check the model schema on fal.ai and the payload lbc-ai-api sends.' };
  if (status === 429)
    return { code: 'fal_rate_limited', retryable: true, action: 'fal rate/concurrency limit. Retry later; do not resubmit blindly if a request_id may already exist.' };
  if (status >= 500)
    return { code: 'fal_upstream_error', retryable: true, action: 'fal/LBC API server error. Retry the same job; finished scenes are kept.' };
  return { code: 'video_failed', retryable: false, action: 'Unclassified video failure. Check lbc-ai-api logs for the fal status/detail (never log the key).' };
}

// Presence-only provider map for diagnostics/docs. Booleans only — a
// secret value can never leak through this.
export function mediaProviderStatus(env: Record<string, string> = {}) {
  const has = (n: string) => Boolean(String(env[n] || '').trim());
  return {
    brain: { provider: 'openai-agent', model: 'gpt-6.3-astra', configured: has('OPENAI_API_KEY'), fallback: has('LBC_API_KEY') ? 'lbc-api' : null, generates_speech_or_video: false },
    tts: { primary: has('LBC_API_KEY') ? 'lbc-api:/v1/tts (gpt-4o-mini-tts)' : null, fallback: has('OPENAI_API_KEY') ? 'openai:/v1/audio/speech (gpt-4o-mini-tts, shuts down 2027-01-06)' : null, last_resort: 'browser speechSynthesis' },
    stt: { primary: 'browser SpeechRecognition', fallback: has('OPENAI_API_KEY') ? 'openai:/v1/audio/transcriptions (gpt-transcribe)' : null },
    video: { primary: has('LBC_API_KEY') ? 'lbc-api:/v1/video -> fal.ai Veo 3.1' : null, openai_sora: false, openai_sora_note: 'Sora 2/Videos API shut down 2026-09-24, no replacement', fal_key_location: 'lbc-ai-api Vercel env FAL_KEY (not this repo)' },
  };
}
