# LBC Browser — Chrome extension for lbchub.site

Gives the LBC AI agent on **lbchub.site** access to your Chrome: open tabs,
search, read pages, and do tasks you ask in plain words
(open / search / click / type / scroll / read / summarize / fill form).
**Approval first** before submit / post / login / purchase / send. Stop button anytime.
It never types into password, payment, or one-time-code fields.
No secrets are stored or sent. Only lbchub.site pages can command it.

## Install (one click, once published)
Install **LBC Ultra — Browser Agent** from the Chrome Web Store and click
**Add to Chrome**. No Developer mode, no zip files. Then pin the LBC icon,
open https://lbchub.site and sign in. The first time a task needs to click,
type, or read on another site, click the LBC icon → **Grant page access** so
Chrome allows the agent on the sites you approve.

Chrome Web Store submission materials (listing copy, permission
justifications, privacy policy draft, checklist) live in `store/`.

## Install for development / testing (before store approval)
1. Download this folder as a zip (GitHub: Code → Download ZIP, or zip just
   `extensions/lbc-browser/`), then unzip it.
2. In Chrome open `chrome://extensions`
3. Turn on **Developer mode** (top right)
4. Click **Load unpacked** and choose the `lbc-browser` folder
   (the one containing `manifest.json`)
5. Pin **LBC Ultra** to the toolbar, open https://lbchub.site → Chat →
   "open your browser" → you should see **Extension connected ✓**
6. First click/type/read task: click the LBC icon → **Grant page access**.

## Use
- In chat: "open hajwheels.com in Chrome", "read that page",
  "open hajwheels.com, then click Book Appointment, then read the page"
- Or click the LBC icon: the side panel opens and **stays with you on any
  tab**, showing the current tab's title/URL live. Type the task there.
- Plain chat: type or speak; **Stop** appears only while a task runs.

## Permissions (minimal)
`activeTab, tabs, scripting, storage, sidePanel` + host access only to lbchub.site.
Page access on other sites is optional and granted by you in the side panel.

## What's new in 2.9.2 — video-failure fix: aliases, customer search, estimate math, reviewer

- Step aliases (`mouse_click`, `action:`, "Mouse Click"...) normalize to
  canonical executor types at planner, goal loop, background, DOM and
  mouse layers — "Unknown step mouseClick" cannot recur; approval retry
  uses the same dispatch as the first try (that hardcoded DOM retry was
  the root bug).
- `customerSearch`: typing a customer name/phone into search/filter
  collapses to one deterministic step — types into the actual customer
  filter ("Search By Name, Phone, Email, Or Vehicle..."), never global
  Search Everything, clicks the matching card (not edit/delete icons).
- Visible mouse glides to click/type targets before acting.
- Anti-loop: same blocked step at most twice, then its signature is
  banned, planner must change strategy; a third identical plan stops
  and asks instead of looping.
- Estimate workflow with specialist roles (lightweight; simple tasks
  skip them): planner -> research tab (part market price + labor
  hours) -> deterministic calculation (labour = hours x LBC Auto rate,
  part + labour totals, missing pieces named, rate never invented) ->
  executor fills part/labour lines and verifies values landed ->
  verifier reads the form -> reviewer gate sends wrong/incomplete
  estimates back before ready preview. Final save/submit still needs
  your one approval.

## What's new in 2.9.0 — tab discipline + persistent mouse + faster seeing

- Tab roles: your current tab is the pinned **work tab** (e.g. LBC Auto
  invoice). Market/price checks go to one reused **research tab**; the
  lbchub.site planner bridge stays in the background and is **never**
  brought to the front mid-task. Returning activates your exact work
  tab **without reloading**, so form state is kept.
- Anti-loop: repeated tab switching with nothing productive between is
  detected and stopped on your work tab instead of opening/closing.
- Researched values (part/labor prices, hours, totals) are remembered
  and carried back to the work tab for the estimate — no re-research.
- Persistent mouse: the LBC cursor is re-injected after navigation and
  tab switches at its last position, and shows for plain click/type too.
- Faster seeing: DOM + element map first, page-read cache, screenshot
  only when blocked / sparse DOM / first look (vision still opt-in).

## What's new in 2.8.0 — organized task brain + mouse control

- Organized automation: every goal is understood first — intent, goal,
  entities, constraints, a plan checklist, success criteria and unknowns.
  The checklist is shown in chat, updated honestly each round (done only
  with page evidence), sent to the AI planner, and saved with the goal
  for resume. The planner replans around blocked steps instead of
  repeating done items.
- Mouse control: a visible **LBC cursor** moves inside the Chrome page
  along a human eased path — move, hover (menus/tooltips), click,
  double-click, right-click, drag & drop, and scroll wheel, at named
  elements or 0-1000 coordinates, with pointer/mouse events and
  verification of what is under the cursor. Final post/submit clicks
  still need the single end approval; password/payment fields are refused.
- Honest limit: the extension mouse works **inside Chrome pages only** —
  it cannot move the Windows/macOS system mouse or control other apps.
  No `debugger` permission is used (it would show a scary debugging bar
  and hurt store review); sites that only accept trusted input may still
  need your own click, and LBC Ultra says so.

## What's new in 2.7.0 — autonomous goal loop

- One goal, no step-by-step: plan → execute → observe (DOM + screenshot
  when 👁 vision is on) → replan, round after round, until the goal is
  done, ready for the single final approval, or blocked on essential info
  only you have (CAPTCHA/login/payment/permission).
- Progress updates in the chat; ordinary blocked steps are replanned
  around automatically instead of handed back to you.
- Safety budgets (rounds/steps/time), no-progress loop detection, Stop
  anytime, and the goal is saved — say "continue" (or reopen the panel)
  to resume exactly where it stopped.

## What's new in 2.6.0 — planner bridge + caption fallback + type-once

- Planner bridge: background lbchub.site tab is polled, pinged, and the
  bridge content script is injected if missing; token wait for fresh tabs;
  diagnostics (host/attempts/token present) instead of a vague failure.
- Fallback captions are generated from the business profile + LBC Ultra
  update context — an instruction like "tell me the new update we did
  today" is never typed as the post.
- Composer typing: clear first, ONE insertion method, exact-once verify
  (no more draft repeated 5x).

## What's new in 2.5.0 — Facebook composer + screenshot permission

- Screenshot (👁) requests `<all_urls>` on the eye tap: `captureVisibleTab`
  requires that or a fresh `activeTab` toolbar click; `https://*/*` page
  access alone does not satisfy Chrome. A failed capture never turns
  vision off; the chat offers “Allow screenshots” once.
- Facebook composer: scored element map (aria-labels, Professional
  dashboard toolbar, already-open dialog textbox), click by tagged
  selector + coordinates, type via insertText/paste/input events, and
  VERIFY the draft is in the composer before the ready preview.
  Hard cap 2 attempts, then an honest stop — no retry loop.
- Say “yes post it” at the ready preview to approve in chat.

## What's new in 2.4.0 — real AI brain + opt-in tab vision
- Every non-trivial request goes to the LBC AI planner FIRST (balanced
  tier), with conversation history, current-page text, and a visible-element
  map (labels + x,y coordinates). Local regex is only a hint and an honest,
  clearly-labelled fallback when AI is unavailable — it no longer masks AI.
  Exact simple commands (open GitHub, scroll, read page, explicit search)
  still run instantly locally.
- Execute → read result → AI verifies against the page → corrective steps
  once if needed. Clarification is asked only when truly essential, and
  your answer continues the same task.
- No lbchub.site tab open? One is opened inactive in the background and
  reused (same existing sign-in/bridge, no new connection, never steals
  focus). Signed out still needs your sign-in there.
- Business memory + media posts: say once “remember my business: name…,
  products…, services…, brand voice…” (saved in this Chrome, editable/
  deletable by chat). Then “make a video and post”, “generate a picture
  and post”, or “post a new update about my products” — Ultra writes the
  caption from your profile, generates media via the existing LBC AI API
  (honest message if unavailable), attaches it, shows ready preview, and
  asks ONE final approval.
- Human-paced browsing: jittered delays, gradual scroll, real mouse/
  keyboard events, one tab per task, read-before-click. Pacing only — no
  fingerprint spoofing or evasion; CAPTCHA/rate-limit stops and asks you.
  Honest limit: some sites may still challenge automation; solving that
  check is yours, then tell Ultra to continue.
- 👁 Vision (opt-in, off by default): tap 👁 or say "see my screen" and
  each request sends a downscaled screenshot of the VISIBLE TAB ONLY
  (captureVisibleTab — not your desktop/other apps) plus elements to the
  planner; verification re-screenshots. Indicator in the tab line, tap 👁
  or say "stop seeing" to stop. Screenshots are skipped on password pages;
  approval still gates post/submit/login/purchase/send.

## What's new in 2.3.0 — plain chat, post flow fixed
- Side panel is just a chat: messages, one input, small voice button,
  current tab on one small line, Stop only while running, approval inline
  in the chat. No quick-action buttons, activity log, or clutter.
- "Post for me on Facebook in my page" asks what the post should say,
  opens Create a post, types the draft, and asks approval ONLY before the
  final Post click (Cancel leaves it unposted).
- Smart planning status is honest: no lbchub.site tab open / signed out /
  session expired are told apart, with a one-tap "Open lbchub.site to
  sign in" button in the chat. No new connections — same planner bridge.
- Mic blocked: inline "Allow microphone" button (permission prompt, then
  Chrome mic settings fallback).

## What's new in 2.2.0 — it answers, summarizes, tolerates typos

- Conversational questions (“how can we improve LBC Ultra?”, “what can we improve here?”) are answered by LBC AI with current-page context — never refused, never a Google search. Signed out, a local answer from the visible page is shown.
- Read/check returns a short summary, not a raw text dump.
- Known sites include LBC Ultra / LBC Hub / LBC AI (lbchub.site); typos tolerated (“cab”, “chek”, “githb”).
- Mic blocked: one clear instruction (chrome://settings/content/microphone), no Listening/blocked loop.

## What's new in 2.1.0 — side panel stays with you
One UI only (duplicate toolbar popup removed): clicking the LBC icon opens
the global side panel, which stays open as you switch tabs and shows the
current tab title/URL live. Read page / click / type act on the tab you are
looking at. Approval is required before submit/post/login/purchase/send —
including real submit buttons — and typing into password/payment/code
fields is refused. Stop is always visible. Only lbchub.site or this side
panel can command the extension.

## What's new in 2.0.1 — real browser control
Known sites open directly (“open GitHub”, even “OPEN GIT HUB”); “sign in to
Gmail” opens the site and clicks Sign in after your approval (you type your
own password); “connect my GitHub” opens it and explains the part only you
can finish; “check my Gmail” opens + reads it; greetings get a reply.
Search happens ONLY when you say search/find/google — unknown requests ask
instead of silently Googling. Simple tasks run locally; complex tasks use
AI planning via lbchub.site, and planner failures (signed out / offline /
server) are shown with a next step, never hidden. Branded side panel with status pills, quick actions, timestamped activity log, prominent
Stop, and plain-language results.

## LBC Ultra side panel (v2)
Click the LBC icon — the side panel opens. Chat/voice tasks, planner via
lbchub.site (sign in there first; no keys in extension), read/click/type/
scroll/search/open, approval before submit/login/purchase/send, Stop + logs.
Store submission zip (manifest.json at zip root, runtime files only) is
built from this folder; see `store/CHECKLIST.md`.
