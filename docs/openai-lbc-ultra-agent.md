# OpenAI LBC Ultra agent (GPT-6.3 Astra)

Server-side only in `base44/shared/openAiAgent.ts`. The agent is the
PRIMARY brain; the unified LBC API is fallback only. No secret in
code/frontend/extension.

## Secrets (Base44)
- `OPENAI_API_KEY` — required to enable the agent.
- `AGENT_ID` — optional override of the agent id
  (`OPENAI_AGENT_ID` accepted as alias; default is the owner's LBC
  Ultra agent). Surrounding quotes/spaces on either value are stripped.
- `LBC_API_KEY` — fallback only (chat/planner) and media generation.

## Connection map (audited on main 5cf4b01)
| Surface | Route | Agent primary? |
|---|---|---|
| Chat (incl. titles, delegation, project tasks) | `chatWithLumina` → `invokeLbcAi` | yes |
| Search / research synthesis | `invokeLbcAi` hosted-search sources + citation validation, `deepSearch` → `invokeLbcAi` | yes (deterministic weather answer bypasses both providers by design) |
| Vision (photo chat) | `invokeLbcAi` image input to agent, denial retry, then LBC | yes |
| Builder | `orchestrateBuild` design/HTML/title → `invokeLbcAi` (HTML gets `agent_timeout_ms: 110000`; the 60s chat cap silently fell back) | yes |
| Extension planner (screenshot vision incl.) | `lbcExtensionPlan` → `invokeOpenAiAgent` directly; only a parseable plan is accepted, else LBC planner; response carries `provider: agent|lbc` | yes |
| Documents, insights, Gmail, knowledge, autopilot, user agents, plugins, meetings, digest, memory, twin-image prompts, video prompt/moderation text | all → `invokeLbcAi` | yes |
| Image/voice/video generation + media status | LBC API only | n/a — agent does not generate media |

`invokeLbcAi` callers may pass `onProviderStatus({provider})`
(`agent`/`lbc`) for diagnostics; no secret or prompt is exposed.
Any agent failure — including a vision denial that survives one short
retry — falls back to the LBC API. Citation validation, JSON
research-source replacement, vision diagnostics and deterministic
weather apply on both paths. Base44 InvokeLLM is not used anywhere.

## Merge coordination
PR #77 (photo-vision bounded providers) rewrites the agent/fallback
block in `lbcAi.ts` and terminal-status handling in `openAiAgent.ts`;
this audit PR touches the config block of `openAiAgent.ts` and adds
provider/timeout plumbing in `lbcAi.ts` — expect a small textual
conflict in `lbcAi.ts` if #77 merges first; keep both the deadline
budgeting (#77) and `agent_timeout_ms`/`onProviderStatus` (this PR).
PR #75 touches `orchestrateBuild` (blank-preview guard) in different
hunks than the builder timeout here.
