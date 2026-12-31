// Base44 function: liveVoiceSession — mint a GPT-Live voice session.
//
// Browser -> this function -> lbc-ai-api POST /v1/live/session -> OpenAI.
// The browser never sees LBC_API_KEY or OPENAI_API_KEY.
//
//   POST { sdp, voice, instructions, surface }
//     -> { sessionId, expiresAt, sdpAnswer, model, voice, voiceMapped }
//
// Drop-in copy: the same file goes in each repo's
// base44/functions/liveVoiceSession/entry.ts (lumina-ai, lbc-auto, lbc-hub).
// It is self-contained (inline voice validation + inline per-IP backstop
// limiter) so no shared import has to exist in the target repo.
//
// v1 is SIGNED-IN ONLY, matching all three surfaces' current voice
// posture (lumina-ai Converse is the signed-in app; lbc-auto LiveTalk is
// in the staff dashboard; lbc-hub LuminaCallMode checks base44.auth.me()
// before every message). Anonymous access needs per-IP minute caps and is
// out of scope. The in-memory limiter below is a backstop against abuse,
// not a billing-grade quota.
//
// No new secret: reuses the existing LBC_API_KEY secret (already set for
// lbcVoice / lbcTranscribe). No Base44 secret changes needed.

import { secrets } from 'base44:runtime';

const LBC_AI_API = 'https://lbc-ai-api.vercel.app/v1';

// GPT-Live voices (40). Default marin — OpenAI's own GPT-Live default.
// Same map as the TTS migration (nova -> marin, fable -> marin,
// onyx -> cedar) so saved voices keep working.
const LIVE_VOICES = new Set([
  'alloy', 'ash', 'ballad', 'beacon', 'bossa', 'cedar', 'cinder', 'coral',
  'delta', 'echo', 'gleam', 'marin', 'meridian', 'quartz', 'ripple',
  'sage', 'shida', 'shimmer', 'stone', 'tempo', 'verse', 'vesper', 'willow',
]);
const LIVE_VOICE_MAP = { nova: 'marin', fable: 'marin', onyx: 'cedar' };
const LIVE_SURFACES = new Set(['lumina', 'lbc-auto', 'lbc-hub']);
const MAX_INSTRUCTIONS_CHARS = 60_000;
const MAX_SDP_CHARS = 32_000;

// Backstop: 10 session mints per IP per hour. A live session bills per
// minute once minted, so the mint itself is the abuse choke point.
const mintHits = new Map();
function mintAllowed(ip, now = Date.now()) {
  const cutoff = now - 3_600_000;
  const recent = (mintHits.get(ip) || []).filter((t) => t > cutoff);
  if (recent.length >= 10) {
    mintHits.set(ip, recent);
    return false;
  }
  recent.push(now);
  mintHits.set(ip, recent);
  if (mintHits.size > 5000) {
    for (const [k, v] of mintHits) if (!v.some((t) => t > cutoff)) mintHits.delete(k);
  }
  return true;
}

function lbcApiKey() {
  // Base44 secrets first (Haj lesson: Deno.env alone missed the secret),
  // then Deno.env as a fallback.
  try {
    const fromSecrets = secrets.get('LBC_API_KEY');
    if (fromSecrets && String(fromSecrets).trim()) return String(fromSecrets).trim();
  } catch { /* fall through */ }
  try {
    const deno = globalThis.Deno;
    return (deno?.env?.get?.('LBC_API_KEY') || '').trim();
  } catch {
    return '';
  }
}

function clientIp(req) {
  const fwd = req.headers.get('x-forwarded-for') || '';
  return fwd.split(',')[0].trim() || req.headers.get('cf-connecting-ip') || 'unknown';
}

function resolveVoice(requested) {
  const raw =
    requested === undefined || requested === null || requested === ''
      ? 'marin'
      : String(requested).toLowerCase();
  if (Object.hasOwn(LIVE_VOICE_MAP, raw)) {
    return { voice: LIVE_VOICE_MAP[raw], voiceRequested: raw, voiceMapped: true };
  }
  if (LIVE_VOICES.has(raw)) return { voice: raw, voiceRequested: raw, voiceMapped: false };
  return null;
}

Deno.serve(async (req) => {
  try {
    if (req.method !== 'POST') {
      return Response.json({ error: 'method not allowed' }, { status: 405 });
    }
    const key = lbcApiKey();
    if (!key) {
      return Response.json({ error: 'LBC_API_KEY is not configured' }, { status: 500 });
    }
    if (!mintAllowed(clientIp(req))) {
      return Response.json({ error: 'too many live voice sessions, try again later' }, { status: 429 });
    }
    const body = await req.json().catch(() => ({}));
    const sdp = typeof body?.sdp === 'string' ? body.sdp.trim() : '';
    if (!sdp || sdp.length > MAX_SDP_CHARS || !sdp.startsWith('v=') || !sdp.includes('m=audio')) {
      return Response.json({ error: 'sdp must be a WebRTC offer containing an audio media line' }, { status: 400 });
    }
    const resolved = resolveVoice(body?.voice);
    if (!resolved) {
      return Response.json({ error: `unknown voice: ${String(body?.voice)}` }, { status: 400 });
    }
    const surface =
      body?.surface === undefined || body?.surface === null || body?.surface === ''
        ? 'lumina'
        : String(body.surface).toLowerCase();
    if (!LIVE_SURFACES.has(surface)) {
      return Response.json({ error: `unknown surface: ${String(body?.surface)}` }, { status: 400 });
    }
    const instructions = typeof body?.instructions === 'string' ? body.instructions : '';
    if (instructions.length > MAX_INSTRUCTIONS_CHARS) {
      return Response.json({ error: 'instructions must be at most 60000 characters' }, { status: 400 });
    }

    const res = await fetch(`${LBC_AI_API}/live/session`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sdp,
        voice: resolved.voice,
        instructions,
        surface,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    // Read the upstream body as TEXT first, then parse. When the API (or
    // the Vercel platform in front of it) fails with a non-JSON body — an
    // HTML error page, a platform timeout — res.json() throws and the
    // catch used to replace the real reason with the bare fallback
    // 'live session request failed'. The raw text is logged and, failing
    // a JSON error field, surfaced (truncated) as the error instead.
    const rawText = await res.text().catch(() => '');
    let data: any = {};
    if (rawText) {
      try {
        const parsed = JSON.parse(rawText);
        if (parsed && typeof parsed === 'object') data = parsed;
      } catch { /* non-JSON upstream body — rawText carries the reason */ }
    }
    if (!res.ok) {
      // Base44 function logs are the only server-side record of a failed
      // mint: log the upstream status + body snippet on every failure.
      // (Never the Authorization header or the API key.)
      console.log(
        `[liveVoiceSession] upstream ${res.status} from lbc-ai-api: ${rawText.slice(0, 500) || '(empty body)'}`,
      );
      const jsonError =
        typeof data?.error === 'string' && data.error ? data.error : '';
      return Response.json(
        {
          error: jsonError || rawText.slice(0, 300) || 'live session request failed',
          upstream_status: res.status,
        },
        { status: res.status === 401 || res.status === 429 ? res.status : 502 },
      );
    }
    return Response.json({
      sessionId: data.sessionId,
      expiresAt: data.expiresAt || null,
      sdpAnswer: data.sdpAnswer,
      model: data.model,
      voice: data.voice,
      voiceMapped: data.voiceMapped ?? resolved.voiceMapped,
    });
  } catch (error) {
    // Includes this function's own fetch throwing (network failure or the
    // 30s abort): log the message so the logs name the failure mode.
    console.log(
      `[liveVoiceSession] request failed: ${error?.message || 'unknown error'}`,
    );
    return Response.json(
      { error: `live session request failed: ${error?.message || 'unknown error'}` },
      { status: 502 },
    );
  }
});
