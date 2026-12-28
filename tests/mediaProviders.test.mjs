import test from 'node:test'; import assert from 'node:assert';
import fs from 'node:fs';
import { synthesizeSpeechOpenAi, transcribeAudioOpenAi, classifyFalBlocker, mediaProviderStatus, cleanVoice } from '../base44/shared/mediaProviders.ts';

const env = { OPENAI_API_KEY: 'test-openai-key' };

test('TTS fallback: OpenAI speech shape, voice allowlist, base64 audio', async () => {
  const calls = [];
  const fetchFn = async (url, opts) => { calls.push([url, opts]); return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }; };
  const out = await synthesizeSpeechOpenAi({ text: 'Hello Mister T', voice: 'nova' }, { env, fetchFn });
  assert.equal(calls[0][0], 'https://api.openai.com/v1/audio/speech');
  assert.deepEqual(JSON.parse(calls[0][1].body), { model: 'gpt-4o-mini-tts', voice: 'nova', input: 'Hello Mister T', response_format: 'mp3' });
  assert.equal(out.audio_base64, 'AQID'); assert.equal(out.provider, 'openai'); assert.equal(out.format, 'mp3');
  assert.equal(cleanVoice('not-a-voice'), 'nova');
});

test('TTS fallback: no key -> 503 openai_not_configured, fetch never called', async () => {
  let called = false;
  await assert.rejects(
    () => synthesizeSpeechOpenAi({ text: 'hi' }, { env: {}, fetchFn: async () => { called = true; } }),
    (e) => e.status === 503 && e.code === 'openai_not_configured');
  assert.equal(called, false);
});

test('TTS fallback: upstream error surfaces status only, no key leak', async () => {
  const fetchFn = async () => ({ ok: false, status: 429, arrayBuffer: async () => new ArrayBuffer(0) });
  await assert.rejects(() => synthesizeSpeechOpenAi({ text: 'hi' }, { env, fetchFn }),
    (e) => e.status === 429 && !e.message.includes('test-openai-key'));
});

test('STT: gpt-transcribe multipart, returns text', async () => {
  const calls = [];
  const fetchFn = async (url, opts) => { calls.push([url, opts]); return { ok: true, status: 200, json: async () => ({ text: '  hello lbc  ' }) }; };
  const out = await transcribeAudioOpenAi({ audio_base64: Buffer.from('fake-webm').toString('base64'), format: 'webm' }, { env, fetchFn });
  assert.equal(calls[0][0], 'https://api.openai.com/v1/audio/transcriptions');
  assert.equal(calls[0][1].body.get('model'), 'gpt-transcribe');
  assert.equal(calls[0][1].body.get('file').name, 'audio.webm');
  assert.equal(out.text, 'hello lbc');
});

test('STT: rejects bad format / bad base64 / oversize before any fetch', async () => {
  let called = false; const fetchFn = async () => { called = true; };
  await assert.rejects(() => transcribeAudioOpenAi({ audio_base64: 'AAAA', format: 'exe' }, { env, fetchFn }), (e) => e.status === 400);
  await assert.rejects(() => transcribeAudioOpenAi({ audio_base64: '!!!not-base64!!!', format: 'webm' }, { env, fetchFn }), (e) => e.status === 400);
  await assert.rejects(() => transcribeAudioOpenAi({ audio_base64: 'A'.repeat(20_000_000), format: 'webm' }, { env, fetchFn }), (e) => e.status === 413);
  assert.equal(called, false);
});

test('fal blocker classification: exact owner action per failure', () => {
  assert.equal(classifyFalBlocker(503, 'video_not_configured').code, 'fal_not_configured');
  assert.match(classifyFalBlocker(503).action, /Vercel/);
  const access = classifyFalBlocker(401, 'Cannot access application fal-ai/veo3.1');
  assert.equal(access.code, 'fal_model_access'); assert.match(access.action, /enable the model/);
  assert.equal(classifyFalBlocker(402, 'insufficient balance').code, 'fal_balance');
  assert.equal(classifyFalBlocker(403).code, 'video_auth_failed');
  assert.equal(classifyFalBlocker(422).code, 'fal_input_invalid');
  assert.equal(classifyFalBlocker(429).retryable, true);
  assert.equal(classifyFalBlocker(500).retryable, true);
});

test('provider status: booleans only, Sora honestly unavailable, no secret values', () => {
  const s = mediaProviderStatus({ OPENAI_API_KEY: 'super-secret-value', LBC_API_KEY: 'also-secret' });
  assert.equal(s.brain.model, 'gpt-6.3-astra');
  assert.equal(s.brain.generates_speech_or_video, false);
  assert.equal(s.video.openai_sora, false);
  assert.match(s.tts.fallback, /2027-01-06/);
  assert.match(s.stt.fallback, /gpt-transcribe/);
  assert.ok(!JSON.stringify(s).includes('super-secret-value'));
  const none = mediaProviderStatus({});
  assert.equal(none.tts.primary, null); assert.equal(none.tts.fallback, null);
  assert.equal(none.tts.last_resort, 'browser speechSynthesis');
});

test('wiring: lbcVoice falls back to OpenAI, lbcTranscribe auth-gated, no secrets in code', () => {
  const voice = fs.readFileSync(new URL('../base44/functions/lbcVoice/entry.ts', import.meta.url), 'utf8');
  assert.match(voice, /synthesizeSpeechOpenAi/);
  assert.match(voice, /lbc-ai-api\.vercel\.app\/v1\/tts/); // LBC API stays primary
  const stt = fs.readFileSync(new URL('../base44/functions/lbcTranscribe/entry.ts', import.meta.url), 'utf8');
  assert.match(stt, /auth\.me/); assert.match(stt, /transcribeAudioOpenAi/);
  for (const src of [voice, stt]) assert.doesNotMatch(src, /sk-[A-Za-z0-9]|fal-[A-Za-z0-9]/);
});

import { ttsTimeouts, cleanSecretValue, TTS_TOTAL_BUDGET_MS } from '../base44/shared/mediaProviders.ts';

test('TTS budget split: primary+fallback share 55s, never stacked 120s', () => {
  const both = ttsTimeouts({ hasLbcKey: true, elapsedMs: 20000 });
  assert.equal(both.lbcMs, 20000);
  assert.equal(both.openAiMs, TTS_TOTAL_BUDGET_MS - 20000);
  assert.ok(both.lbcMs + both.openAiMs <= TTS_TOTAL_BUDGET_MS);
  assert.equal(ttsTimeouts({ hasLbcKey: false, elapsedMs: 0 }).openAiMs, TTS_TOTAL_BUDGET_MS);
  assert.equal(ttsTimeouts({ hasLbcKey: true, elapsedMs: 999999 }).openAiMs, 5000); // floor
  const voice = fs.readFileSync(new URL('../base44/functions/lbcVoice/entry.ts', import.meta.url), 'utf8');
  assert.match(voice, /ttsTimeouts/);
  assert.doesNotMatch(voice, /AbortSignal\.timeout\(60000\)/);
});

test('secret quote-strip: quoted OPENAI_API_KEY / model values are cleaned', async () => {
  assert.equal(cleanSecretValue('  "abc123" '), 'abc123');
  assert.equal(cleanSecretValue("'abc123'"), 'abc123');
  const calls = [];
  const fetchFn = async (url, opts) => { calls.push(opts); return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1]).buffer }; };
  await synthesizeSpeechOpenAi({ text: 'hi' }, { env: { OPENAI_API_KEY: '"quoted-key"', OPENAI_TTS_MODEL: "'gpt-4o-mini-tts'" }, fetchFn });
  assert.equal(calls[0].headers.Authorization, 'Bearer quoted-key');
  assert.equal(JSON.parse(calls[0].body).model, 'gpt-4o-mini-tts');
});

test('fal labels coordinate PR76: plain 401 = video_auth_failed, model-access distinct', () => {
  const plain = classifyFalBlocker(401, 'Invalid API key');
  assert.equal(plain.code, 'video_auth_failed');
  assert.match(plain.action, /LBC_API_KEY exactly matches/);
  assert.match(plain.action, /Production \(not only Preview\)/);
  assert.match(plain.action, /OPENAI_API_KEY in Base44 powers chat only/);
  assert.match(plain.action, /no quotes or spaces/);
  assert.doesNotMatch(plain.action, /Bearer/);
  assert.equal(classifyFalBlocker(401, 'Cannot access application fal-ai/veo3.1').code, 'fal_model_access');
  assert.equal(classifyFalBlocker(403, 'Forbidden').code, 'video_auth_failed');
});

test('classifier is wired into videoJobs (not dead code); docs use AGENT_ID', () => {
  const vj = fs.readFileSync(new URL('../base44/shared/videoJobs.ts', import.meta.url), 'utf8');
  assert.match(vj, /import \{ classifyFalBlocker \} from '\.\/mediaProviders\.ts'/);
  assert.match(vj, /const fal = classifyFalBlocker\(status, detail \|\| code\)/);
  assert.match(vj, /fal\.code === 'fal_model_access'/);
  assert.match(vj, /'fal_balance'/); // error_code label in videoJobView
  const docs = fs.readFileSync(new URL('../docs/voice-video-providers.md', import.meta.url), 'utf8');
  assert.match(docs, /`AGENT_ID`/);
  assert.match(docs, /OPENAI_AGENT_ID` accepted as alias/);
});
