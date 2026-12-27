# OpenAI LBC Ultra agent (GPT-6.3 Astra)
Server-side only in `base44/shared/openAiAgent.ts`, called from `invokeLbcAi`.
Set Base44 secrets: `OPENAI_API_KEY` (required to enable), `OPENAI_AGENT_ID` (optional override; defaults to agent_6b3054aefc7c81918c9342859091122b).
No secret in code/frontend. Any OpenAI failure falls back to LBC API (`LBC_API_KEY`).
