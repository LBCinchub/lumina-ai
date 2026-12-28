# Video provider: fal.ai (not OpenAI Sora)

Chat/Studio video renders through fal.ai (Veo 3.1 Lite, with alternate fal
models as fallback) via the LBC AI API: Base44 `videoJobs` ->
`POST https://lbc-ai-api.vercel.app/v1/video` -> fal.ai queue. The fal key
never lives in this repo or in Base44.

## Why not OpenAI / Sora?

`OPENAI_API_KEY` in Base44 powers the chat agent only
(`base44/shared/openAiAgent.ts`). It cannot generate video: OpenAI shut
down the Sora 2 models and the Videos API on **2026-09-24**, with no
one-to-one replacement API
(https://developers.openai.com/api/docs/models/sora-2). Do not wire
`/v1/videos` or `sora-2` into `videoJobs` — those calls will fail.

## Keys and where each one lives

| Secret | Lives in | Used for |
| --- | --- | --- |
| `LBC_API_KEY` | Base44 secrets **and** Vercel `lbc-ai-api` (same value) | Base44 authenticating to the LBC AI API |
| `FAL_KEY` | Vercel `lbc-ai-api`, **Production** | LBC AI API calling fal.ai |
| `OPENAI_API_KEY` | Base44 secrets | Chat agent only — not video |

## Fixing a video 401 (owner checklist)

A 401 means a key was rejected. Trying other fal models with the same key
cannot fix it, so the code now stops and reports the first error. Check,
in order:

1. Base44 `LBC_API_KEY` exactly matches the Vercel `lbc-ai-api` auth
   value (a mismatch fails before fal is ever called).
2. `FAL_KEY` in Vercel `lbc-ai-api` is set for **Production**, not only
   Preview. It must be a current fal.ai API key from the account that has
   balance, pasted with no quotes or spaces. If unsure whether the stored
   value is valid, create a new key in the fal.ai dashboard and replace
   it — "a value exists in Vercel" does not prove it is the right value.
3. **Redeploy `lbc-ai-api` after any env change.** Existing deployments
   keep the old env values, so editing `FAL_KEY` without redeploying
   changes nothing.
4. Tap Try Again on the failed video; finished scenes are kept.

Different failure, different fix: `Cannot access application
fal-ai/veo3.1` means the key was accepted but that model is not enabled
for it — the code then falls back to alternate fal models automatically.
A 402 means the fal account needs API credits (free dashboard generations
do not cover API calls).
