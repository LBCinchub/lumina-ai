import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { synthesizeSpeechOpenAi, TTS_VOICES, ttsTimeouts } from '../../shared/mediaProviders.ts';

// Warm human voice. Primary: unified LBC AI API POST /v1/tts
// (gpt-4o-mini-tts, default nova) with LBC_API_KEY. Fallback: direct
// OpenAI POST /v1/audio/speech with OPENAI_API_KEY (already set for the
// GPT-6.3 agent) when the LBC key is missing or the LBC API fails, so
// voice keeps working if either provider is down. Last resort remains
// browser speech synthesis in src/lib/lbcVoice.js.
// NOTE: gpt-4o-mini-tts / the whole Speech API shuts down 2027-01-06;
// replacement gpt-realtime-2.1-mini is Realtime-only (separate project,
// see docs/voice-video-providers.md). Server-side only, auth required,
// caps + voice allowlist. No Base44 integration credits spent.
const LBC_TTS_API = 'https://lbc-ai-api.vercel.app/v1/tts';
export const VOICES = TTS_VOICES;
const MAX_CHARS = 2000;

async function lbcApiKey(): Promise<string> {
  try {
    const runtime: any = await import('base44:runtime');
    const value = runtime?.secrets?.get?.('LBC_API_KEY');
    if (value) return String(value).trim();
  } catch (_) { /* env fallback */ }
  try { return ((globalThis as any).Deno?.env?.get?.('LBC_API_KEY') || '').trim(); }
  catch (_) { return ''; }
}

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, MAX_CHARS) : '';
    if (!text) return Response.json({ error: 'Nothing to say.' }, { status: 400 });
    const voice = VOICES.includes(body.voice) ? body.voice : 'nova';

    // One shared deadline for primary + fallback (never 60s + 60s).
    const startedAt = Date.now();
    let lbcStatus = 0;
    const key = await lbcApiKey();
    if (key) {
      try {
        const upstream = await fetch(LBC_TTS_API, {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, voice }),
          signal: AbortSignal.timeout(ttsTimeouts({ hasLbcKey: true }).lbcMs),
        });
        const data: any = await upstream.json().catch(() => ({}));
        if (upstream.ok && data?.audio_base64) {
          return Response.json({ audio_base64: data.audio_base64, format: data.format || 'mp3', voice: data.voice || voice, model: data.model || null, provider: 'lbc-api' });
        }
        lbcStatus = upstream.ok ? 502 : upstream.status;
      } catch (_) { lbcStatus = 502; /* fall through to OpenAI */ }
    }

    try {
      const speech = await synthesizeSpeechOpenAi({ text, voice }, { timeoutMs: ttsTimeouts({ hasLbcKey: Boolean(key), elapsedMs: Date.now() - startedAt }).openAiMs });
      return Response.json(speech);
    } catch (e: any) {
      const status = lbcStatus || e?.status || 502;
      const msg = status === 429 ? 'Too much talking at once — wait a moment.'
        : (!key && e?.code === 'openai_not_configured')
          ? 'Voice service is not set up yet (set LBC_API_KEY or OPENAI_API_KEY in Base44 secrets).'
          : status === 401 ? 'Voice service is not set up yet (API key).'
          : 'Warm voice could not speak. Try again.';
      return Response.json({ error: msg }, { status: status === 503 ? 503 : status });
    }
  } catch (_) {
    return Response.json({ error: 'Warm voice could not speak. Try again.' }, { status: 500 });
  }
}
