import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { transcribeAudioOpenAi } from '../../shared/mediaProviders.ts';

// Server speech-to-text fallback for browsers without SpeechRecognition
// (the current primary in src/hooks/useSpeechInput.js). Client sends a
// short MediaRecorder clip as { audio_base64, format } (webm/mp3/m4a/
// wav/ogg/flac/mp4, capped in mediaProviders.ts); transcription runs on
// OpenAI gpt-transcribe with the server-side OPENAI_API_KEY (already set
// for the GPT-6.3 agent). Auth required; audio is never stored. Returns
// { text, model, provider }. Frontend wiring is intentionally separate:
// call this only when SpeechRecognition is unsupported/errors, so the
// working live-voice echo/barge-in path is untouched.
export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    try {
      const out = await transcribeAudioOpenAi({ audio_base64: body.audio_base64, format: body.format });
      return Response.json(out);
    } catch (e: any) {
      const status = [400, 413, 429, 503].includes(e?.status) ? e.status : 502;
      const msg = e?.code === 'openai_not_configured'
        ? 'Voice input fallback is not set up yet (OPENAI_API_KEY secret missing in Base44).'
        : status === 429 ? 'Too much voice input at once — wait a moment.'
        : status === 400 || status === 413 ? e.message
        : 'Voice input could not be transcribed. Try again.';
      return Response.json({ error: msg }, { status });
    }
  } catch (_) {
    return Response.json({ error: 'Voice input could not be transcribed. Try again.' }, { status: 500 });
  }
}
