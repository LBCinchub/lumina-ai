# LBC Ultra open-source agent — decision record

Status: **decision + fork created + provider proxy built. Nothing here is
merged, published, or live.** The fork now exists —
https://github.com/LBCinchub/nanobrowser @ `09ffdf4` — and this branch
adds the server-side provider endpoint it will call
(`base44/functions/lbcUltraChat/`, §5). The current hand-rolled extension
in `extensions/lbc-browser/` stays in place and untouched until the fork
passes the live tests in §6. Attribution duties live in
[`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md).

Baseline audited: `LBCinchub/lumina-ai` @ `5cf4b01`.

## 1. Decision

Stop extending the hand-rolled extension engine. Adopt proven open-source
cores and spend LBC effort on branding, the LBC API provider, auth, and
approval policy:

1. **Nanobrowser** (Apache-2.0, TypeScript, MV3 side-panel browser agent,
   `chrome.debugger` + Puppeteer, multi-tab tab groups, Stop, Ask/Auto
   approval modes, attachments/vision, voice) —
   https://github.com/nanobrowser/nanobrowser
   Forked as https://github.com/LBCinchub/nanobrowser @ `09ffdf4`;
   rebrand LBC, keep Apache notices, point it at the LBC provider
   endpoint (`lbcUltraChat`, §5) as an OpenAI-compatible provider.
2. **Alibaba page-agent** (MIT, in-page DOM agent) —
   https://github.com/alibaba/page-agent
   Use for lbchub.site **own-site** control only (our pages, our DOM),
   installed from npm and wired to the LBC API. Never the demo CDN.
3. **assistant-ui** (chat UI components) — candidate to replace the
   hand-rolled side-panel/site chat presentation only. Verify its current
   licence and pin a version before vendoring; it fixes presentation, not
   agent behaviour.

Rejected, with reasons: Skyvern and LibreChat admin code (AGPL),
Open WebUI (branding licence), bolt.diy (WebContainers commercial
runtime), page-agent demo CDN (evaluation-only terms). See
`THIRD_PARTY_NOTICES.md`.

## 2. Why: audit findings in the current engine

- `extensions/lbc-browser/background.js` is an ~859-line monolith.
- Stop/queue state is in-memory and is lost on MV3 service-worker restart.
- The synthetic in-page mouse is duplicated across modules and disappears.
- Vision sends inline base64 that is silently dropped on some paths.
- `liveSearch` scrapes DuckDuckGo/Bing and filters results to empty.
- The builder iframe renders blank under its sandbox.
- Live reports: the agent switches back to LBC Ultra instead of staying on
  the target site, loops opening/closing/clicking, Stop does not work, a
  service-worker error (`min is not defined`) broke the sidebar, and a
  draft copied the user's instruction five times instead of writing a
  caption.

These are engine-architecture problems (state persistence, tab discipline,
DOM/vision grounding, action loop), not prompt tweaks. That is what the
adopted cores already solve.

## 3. Live-fail → fix mapping (honest)

| Live fail | Fix source | Verdict |
|---|---|---|
| Switches back to LBC Ultra instead of staying on target site; loses research notes | Nanobrowser multi-tab/tab-group model: work tab stays pinned in its group, research happens in grouped tabs, results return to the task | Expected fix; must pass §6 estimate test live |
| Stuck opening/closing/clicking, loops | Nanobrowser planner/navigator loop with step budget and page-state grounding via `chrome.debugger`/Puppeteer instead of synthetic DOM clicking | Expected fix; anti-loop behaviour verified in §6 |
| Mouse disappears / duplicated synthetic mouse | Real input via CDP (`chrome.debugger`) replaces the fake cursor; any visible cursor becomes a pure overlay driven from one place | Expected fix; overlay persistence still LBC's to verify |
| Stop does not work; state lost on MV3 worker restart | Nanobrowser task state/Stop handling is built for MV3; LBC must still verify Stop mid-task and after worker restart | Expected fix, explicitly gated in §6 |
| Service-worker crash (`min is not defined`) | Typed, bundled TypeScript build replaces the hand-concatenated monolith; a whole class of undefined-global errors becomes compile-time failures | Expected fix |
| Copied instruction 5× instead of writing caption | Real agent loop with structured tool calls (Nanobrowser) + approval-before-final (keep-zone) so a bad draft is caught at preview | Expected fix; caption quality still depends on the LBC API model |
| Vision inline-base64 silently dropped | Nanobrowser attachment/vision pipeline; failures must surface as errors, never silent drops | Expected fix, gated by the vision test in §5 |
| liveSearch DDG/Bing scrape filtered to empty | Agent browses real pages in real tabs (Nanobrowser) instead of scraping search HTML; site chat search is a separate server-side concern | Fix for extension research; **no fix claimed** for lbchub.site chat search — that needs its own server-side search provider |
| Own-site control (fill LBC forms/pages) fragile | page-agent in-page DOM agent on lbchub.site pages, text-DOM grounding, no screenshots needed | Expected fix for own-site only; not a general web agent |
| Chat presentation (layout, streaming, attachments UI) | assistant-ui components, if licence/version check passes | Presentation only; no behaviour fix claimed |
| Video generation fal 401 | **No open-source fix.** This is a provider credential/scope/balance problem on the fal key behind the LBC API (key format/scope/allowlist/prepaid balance). Fix is operational: correct `Authorization: Key <FAL_KEY>` handling, scope, and balance in the API deployment | **Honest no-fix** from this adoption |
| Builder iframe sandbox blank | **No fix from Nanobrowser/page-agent/assistant-ui.** The builder preview is our own iframe/sandbox/CSP configuration; it needs its own debugging PR (sandbox flags, CSP frame-ancestors, Base44 preview origin) | **Honest no-fix** from this adoption |

## 4. Fork + rebrand sequence

1. **Fork — done.** https://github.com/LBCinchub/nanobrowser @ `09ffdf4`
   ("add same as is" — Apache-2.0 permits this; keep `LICENSE`, any
   `NOTICE`, and all headers). The Muse GitHub App integration could not
   fork outside its installed repositories
   (`403 Resource not accessible by integration`), so the account owner
   created it in the GitHub UI.
2. **Track upstream.** Keep `upstream` remote; the fork point (`09ffdf4`)
   is recorded in `extensions/lbc-browser/UPSTREAM.md` and
   `THIRD_PARTY_NOTICES.md`.
3. **Rebrand in the fork:** name, icons (LBC Ultra teal logo), side-panel
   strings, store listing. Mark every modified upstream file per
   Apache-2.0 §4(b); keep attribution + NOTICE (see
   `THIRD_PARTY_NOTICES.md`). No Nanobrowser trademark use beyond factual
   attribution.
4. **Provider wiring** (§5) as the only functional change in the first
   fork PR, so behaviour differences are attributable.
5. **Keep-zone graft** (§7): Base44 auth, token bridge, approval policy,
   allowlist — as small, reviewed patches on top of the fork, each marked
   as modified.
6. **Live-test gate** (§6) in the user's Chrome. Only after it passes do
   we discuss replacing `extensions/lbc-browser/` in this repo and a new
   Chrome Web Store submission. The legacy engine is deleted only in a
   separate, approved PR after the fork is proven — never before.
7. **page-agent** lands separately on lbchub.site (npm package, LBC API
   endpoint, own-site pages only), behind the same approval-before-final
   rule. It does not replace the extension.

## 5. LBC API provider wiring + test gate

Nanobrowser talks to OpenAI-compatible providers; LBC's contribution is a
provider entry pointing at the LBC provider endpoint, built on this
branch as the Base44 function `base44/functions/lbcUltraChat/entry.ts`
(core: `base44/shared/lbcUltraChatProxy.ts`, tests:
`tests/lbcUltraChat.test.mjs`):

- **Endpoint:** `https://lbchub.site/functions/lbcUltraChat` — a single
  Base44 function path. `POST` = chat completions; body-less `GET` =
  OpenAI-style models list (only `gpt-6.3-astra`); `OPTIONS` = CORS
  preflight for `chrome-extension://` origins and lbchub.site. Caveat to
  verify when wiring the fork: OpenAI SDKs append `/chat/completions`
  (and `/models`) to the configured base URL — if Base44 does not route
  those subpaths to the function, the fork's provider entry must post to
  the exact function URL instead. Not yet live-verified.
- **Provider key = lbchub session token.** The user enters their
  lbchub.site session token (`base44_access_token`) as the provider
  "API key" in the fork; it arrives as `Authorization: Bearer <token>`
  and the function requires Base44 auth (`createClientFromRequest` +
  `auth.me()`), returning `401` with code `signed_out` otherwise.
- **Secrets stay server-side.** The real `OPENAI_API_KEY` is read from
  Base44 secrets (Deno env fallback) inside the function and sent only
  to `https://api.openai.com/v1/chat/completions` — never in this repo,
  the fork, or the extension package, and never logged. Missing secret
  ⇒ `503 provider_not_configured`; upstream key rejection ⇒ `502
  upstream_auth_failed` (not 401, so the client does not blame the
  user's session token).
- **Model forced** to `gpt-6.3-astra` whatever the client requests.
  `messages`, `tools`, `tool_choice`, `stream` (SSE passed through
  unbuffered) and the usual sampling knobs pass through an allowlist;
  unknown fields are dropped, `max_tokens`/`max_completion_tokens` are
  capped (8192), upstream calls time out (120s), and errors are
  OpenAI-shaped (`{error:{message,type,code}}`) so the fork's provider
  surfaces the real reason.

Before any rebrand polish, the provider must pass a hard gate, because an
agent core is only as good as the model's tool use:

- **Tool-calling test:** the LBC API model emits valid, schema-conforming
  tool calls for click/type/navigate/done across a scripted multi-step
  task, with no malformed-JSON fallbacks.
- **Vision test:** a screenshot attachment is actually received and
  described by the model (the exact path that silently dropped base64 in
  the legacy engine); failure must be a visible error.
- **Long-task test:** a 20+ step task completes without context blow-up
  or repeated identical actions.
- **Stop test:** Stop halts within one step, mid-navigation and
  mid-typing, and state survives an MV3 service-worker restart.

If the LBC API model fails tool-calling/vision, the fork still stands, but
the provider model must change — do not paper over it with local rules
answering first (standing direction: real AI intelligence, plain chat).

## 6. Live acceptance tests (user's Chrome, before any replace/merge)

1. **Estimate test:** from LBC Auto estimate, research the market part
   price and labour time in other tabs, return to the estimate, fill part
   price + labour hours × LBC Auto rate, stop at ready preview for
   approval. Agent stays on target, mouse visible, no loop.
2. **Tire test:** a second, different real task (e.g. tire size/price
   lookup → fill) to prove it is not overfit to one flow.
3. **Stop test:** interrupt both tasks mid-run; Stop works every time,
   including after the service worker has been idle/restarted.
4. **Approval test:** Ask mode asks before submit/send/delete/upload;
   nothing final happens without the user's approval.

Pass = all four, in the user's browser, reported honestly per feature.
Code tests passing is not a pass.

## 7. Keep-zone (do not lose in the move)

- **Base44 auth** — identity/session stays as it is.
- **`content.js` token bridge** — the lbchub.site ↔ extension token
  hand-off; secrets remain server-side, never in the extension package.
- **Approval-before-final** — prepare everything to ready position, ask
  once at the end (maps to Nanobrowser Ask mode; Auto only where the user
  explicitly enables it).
- **lbchub.site allowlist** — the bridge only trusts our origin.
- **Server-side secrets** — provider keys live in Base44/API deployment
  configuration, names only in code/docs. `OPENAI_API_KEY` is read only
  inside `lbcUltraChat`; the only credential the fork ever holds is the
  user's own lbchub session token, entered as its provider key (§5).
- **LBC branding** — LBC Ultra name, teal logo, plain-chat side panel;
  everything LBC, not Lumina (only the token stays Lumina).

## 8. Chrome Web Store risk: `chrome.debugger`

Nanobrowser's power comes from the `debugger` permission (CDP). That is
also the biggest store-review risk:

- `chrome.debugger` is a sensitive permission; the listing must justify
  it plainly: user-invoked automation of the user's own tabs, visible
  "debugging this browser" banner while attached, no silent background
  control.
- Review will scrutinise broad host permissions + debugger together;
  keep host permissions as narrow as the product allows, document data
  flow (page content → LBC API) in the privacy policy, and keep the
  existing privacy/Limited Use wording accurate for the new engine.
- While `chrome.debugger` is attached Chrome shows a banner the user can
  use to cancel — that is a feature for trust; do not try to hide it.
- Fallback if review rejects `debugger`: ship the page-agent own-site
  experience + legacy extension while appealing/redesigning; do not
  quietly re-add synthetic-click hacks to the fork.
- Trader/publisher declarations, unlisted-first rollout, and the existing
  submission checklist still apply; refresh them for the new package
  (permissions change ⇒ justification text changes).

## 9. What this PR does and does not do

Does: records the decision, attribution duties, fix mapping, sequence,
gates, keep-zone, and store risk; marks the current engine legacy in
`extensions/lbc-browser/UPSTREAM.md`; records the fork
(https://github.com/LBCinchub/nanobrowser @ `09ffdf4`); and adds the
server-side OpenAI-compatible provider endpoint
(`base44/functions/lbcUltraChat/` + `base44/shared/lbcUltraChatProxy.ts`
+ `tests/lbcUltraChat.test.mjs`) the fork will call with the user's
lbchub session token as its provider key (§5).

Does not: vendor any upstream code into this repo, change any extension
behaviour, merge, publish, or add secrets. The proxy is code-tested
(mocked auth/fetch) only — it is not live until this branch merges,
Base44 publishes, the `OPENAI_API_KEY` secret is confirmed set, and the
fork's provider wiring passes the §5 gate and §6 live tests. The legacy
extension keeps working exactly as before.
