# Voice / video providers audit (2026-12-26)

What is actually connected in this repo, what GPT-6.3 can and cannot do,
and the exact blockers. No secret values anywhere below — names only.

## Brain: GPT-6.3 Astra — yes, already connected, text-out only
- `base44/shared/openAiAgent.ts` calls the OpenAI Agents API
  (`POST /v1/agents/sessions`, `OpenAI-Beta: agents=v1`) with the saved
  LBC Ultra agent (default id in code, `AGENT_ID` overrides it (`OPENAI_AGENT_ID` accepted as alias; surrounding quotes/spaces on secret values are stripped — PR #78)) when
  the Base44 secret `OPENAI_API_KEY` is set; every failure falls back to
  the LBC AI API (`LBC_API_KEY`). Chat, research, vision, documents and
  the extension planner all ride this via `invokeLbcAi`.
- `gpt-6.3-astra` is a real current model (released 2026-12-11; Agents
  API model list includes it). Inputs: text, image, audio. Output: text
  only. It can *hear* a recording and inspect video frames (`video_read`
  in Responses), but it does **not** generate speech or video. Voice and
  video therefore stay on separate providers below — that is correct,
  not a missing wire.

## TTS (her voice)
- Before: LBC AI API `POST /v1/tts` (gpt-4o-mini-tts, nova default) via
  `base44/functions/lbcVoice`, browser `speechSynthesis` last resort in
  `src/lib/lbcVoice.js`. Single point of failure: no `LBC_API_KEY` or
  LBC API down = robot browser voice.
- This PR: `lbcVoice` falls back to direct OpenAI
  `POST /v1/audio/speech` (`base44/shared/mediaProviders.ts`,
  `synthesizeSpeechOpenAi`) using the already-configured
  `OPENAI_API_KEY`. Same voices/mp3/`{audio_base64, format, voice}`
  contract; response gains `provider: "lbc-api" | "openai"`.
  Timeouts share one 55s budget (LBC 20s, OpenAI the remainder;
  full 55s when no LBC key) — never stacked 60s + 60s.
- **Deadline:** all OpenAI Speech API models (incl. gpt-4o-mini-tts)
  shut down **2027-01-06**. The named replacement
  `gpt-realtime-2.1-mini` runs only on the Realtime API (WebRTC/
  WebSocket, ephemeral client tokens minted server-side) — it cannot be
  swapped into `/v1/audio/speech`, and generated speech may not match
  the text word-for-word. Migrating the call screen to Realtime or
  GPT-Live (`gpt-live-1.2`, full-duplex + live video input, Dec 18) is
  the real next project; this PR does not pretend otherwise.
  `OPENAI_TTS_MODEL` secret can override the model id meanwhile.

## STT (hearing the user)
- Before: browser `SpeechRecognition` only
  (`src/hooks/useSpeechInput.js`, + extension side panel). No server
  transcription existed, so unsupported browsers got no voice input.
- This PR: `base44/functions/lbcTranscribe` (auth required) accepts a
  short clip `{audio_base64, format}` (webm/mp3/m4a/wav/ogg/flac/mp4,
  10 MB cap, never stored) and transcribes with OpenAI
  **`gpt-transcribe`** — the current recommended file model
  (`whisper-1`/`gpt-4o-transcribe*` are deprecated, shutdown
  2027-02-26; do not build on them). `OPENAI_STT_MODEL` overrides.
- Not wired into the call screen yet, on purpose: the live echo/barge-in
  path works and should not be disturbed. Next step is a MediaRecorder
  fallback in `useSpeechInput` only when `SpeechRecognition` is
  unsupported or errors with `service-not-allowed`/`network`.

## Video
- Current: fal.ai Veo 3.1 (Lite default; fast/Kling fallbacks already in
  `videoJobs.ts`) via LBC AI API `POST /v1/video`, so no Base44 credits.
  The fal key lives in the **lbc-ai-api Vercel project** as `FAL_KEY` —
  not in this repo and not in Base44.
- **No OpenAI video fallback exists:** Sora 2 and the Videos API were
  shut down 2026-09-24 with no one-to-one replacement. Do not add
  `sora-2` calls.
- fal blocker, exactly: `classifyFalBlocker()` in `mediaProviders.ts`
  maps each failure to a label + owner action, coordinated with
  PR #76 (merged first; this PR rebased onto it). Two different 401s:
  "Cannot access application fal-ai/veo3.1" = the fal key was
  **accepted** but that model is not enabled for it
  (`fal_model_access`; alternate fal models are tried automatically,
  then enable the model for the key/account at fal.ai); plain
  401/403 = a key was **rejected** (`video_auth_failed`; exact owner
  checklist in the job error). Also: 503 = `FAL_KEY` missing in
  Vercel Production (`fal_not_configured`, add + redeploy lbc-ai-api);
  402 = no balance (`fal_balance`, top up fal credits). The
  classifier is wired into `videoJobs.ts` (`runVideoJob` error text +
  `videoJobView` error_code) for those four cases; 404/422/429/5xx
  are classified in `mediaProviders.ts` but still surface through the
  generic job-error branch, same as before this PR.

## Secrets checklist (names only)
Base44 secrets for this app: `OPENAI_API_KEY` (brain + now TTS/STT
fallback), `LBC_API_KEY` (chat/TTS/video primary), optional `AGENT_ID` (alias `OPENAI_AGENT_ID`),
`OPENAI_TTS_MODEL`, `OPENAI_STT_MODEL`. Paste values with no
surrounding quotes/spaces (code strips them, but clean is better).
Vercel (lbc-ai-api): `FAL_KEY` for video. Nothing secret in code,
frontend, or this doc.

## Tests
`node --test tests/mediaProviders.test.mjs` — mocked fetch only:
TTS shape/allowlist/no-key/error, STT multipart + rejection caps,
fal classification, provider-status secret hygiene, wiring checks.
Live provider calls still need a post-merge smoke test with real keys
(speak one line with LBC API key removed in a test app, transcribe a
5-second clip, submit one 4s video) — not claimed done here.
