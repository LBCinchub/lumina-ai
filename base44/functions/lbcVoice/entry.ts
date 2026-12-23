import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Warm human voice via unified LBC AI API POST /v1/tts
// (gpt-4o-mini-tts, default nova). Server-side only: LBC_API_KEY from
// Base44 secrets (secrets.get first, Deno.env fallback), never browser.
// Auth required, caps, allowlist. No Base44 integration credits spent.
const LBC_TTS_API = 'https://lbc-ai-api.vercel.app/v1/tts';
export const VOICES = ['nova','coral','shimmer','onyx','echo','ash','alloy','ballad','fable','sage','verse'];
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
    const key = await lbcApiKey();
    if (!key) return Response.json({ error: 'Voice service is not set up yet (LBC_API_KEY secret missing in Base44).' }, { status: 503 });
    const upstream = await fetch(LBC_TTS_API, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voice }),
      signal: AbortSignal.timeout(60000),
    });
    const data: any = await upstream.json().catch(() => ({}));
    if (!upstream.ok || !data?.audio_base64) {
      const msg = upstream.status === 429 ? 'Too much talking at once — wait a moment.'
        : upstream.status === 401 ? 'Voice service is not set up yet (API key).'
        : 'Warm voice could not speak. Try again.';
      return Response.json({ error: msg }, { status: upstream.ok ? 502 : upstream.status });
    }
    return Response.json({ audio_base64: data.audio_base64, format: data.format || 'mp3', voice: data.voice || voice, model: data.model || null });
  } catch (_) {
    return Response.json({ error: 'Warm voice could not speak. Try again.' }, { status: 500 });
  }
}
