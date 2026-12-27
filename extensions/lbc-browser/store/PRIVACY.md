# Privacy Policy — LBC Ultra — Browser Agent (Chrome extension)

*Draft for hosting at a public URL (e.g. https://lbchub.site/extension-privacy)
before Chrome Web Store submission. Confirm the contact email and effective
date, then publish this page and put its URL in the Developer Dashboard.*

Effective date: [TO CONFIRM]
Contact: [TO CONFIRM — support email]

## What this extension does

LBC Ultra — Browser Agent lets you ask the LBC AI assistant to perform
browsing tasks (open, search, read, click, type, scroll, fill forms) in your
own Chrome, from the extension side panel or from lbchub.site. It asks
for your approval before risky actions such as submit, login, purchase,
send, delete, book, pay, or confirm, and you can stop a task at any time.

## Data we handle

- **Task instructions.** Text you type in the side panel (and transcripts of
  voice input, see below) is sent over HTTPS to lbchub.site
  (`/functions/lbcExtensionPlan`, with your lbchub.site sign-in cookie) so
  the LBC AI service can plan the task, and is forwarded from there to the
  LBC AI planning service — the owner's OpenAI LBC Ultra agent, with the
  LBC AI API (`lbc-ai-api.vercel.app`) as fallback — to generate the
  plan/reply. Tasks run
  from the side panel, and tasks run while signed out or offline, are
  parsed locally in the extension and are not sent.
- **Page content.** When your task refers to the current page (for example
  "summarize this page"), the page title, URL, and up to about 6,000
  characters of its visible text are included in the planning request
  above. When you use "Read page", the page title, URL, and up to 8,000
  characters of visible text are shown in the extension panel, or returned
  to your own lbchub.site chat if you requested it from there.
- **Voice input.** If you click Voice, Chrome's built-in speech recognition
  converts your speech to text; Chrome may process audio using Google's
  speech services depending on your Chrome version and settings. Only the
  resulting transcript is treated as a task instruction, as described
  above. The extension does not record or store audio.
- **Local task log.** The extension stores the last 60 task-log entries
  (timestamps, step descriptions, URLs opened, page titles read) and a
  running/stopped flag in Chrome's local extension storage on your device,
  so the side panel can show progress. This log is not transmitted
  to us. Removing the extension deletes it.
- **Account session.** Planning requests include your lbchub.site sign-in
  cookie so the server can verify your account. The extension itself does
  not read, store, or send your password, and it contains no API keys.

## What we do not do

- We do not sell your data, use it for advertising, or use it to determine
  creditworthiness.
- We do not use task or page data for any purpose unrelated to carrying
  out the browser task you asked for.
- The extension contains no analytics or tracking code and does not
  collect your browsing history. It only accesses pages you direct it to,
  and page access on sites other than lbchub.site is optional, granted by
  you in Chrome, and revocable at any time in `chrome://extensions`.
- Only lbchub.site pages and the extension's own side panel can
  command the extension.

## Limited Use

LBC Ultra — Browser Agent's use of information received from Chrome APIs
adheres to the Chrome Web Store User Data Policy, including the Limited
Use requirements: data is collected and used only as necessary to provide
the user-facing browser-task feature described above, is not transferred
to third parties except as necessary to provide that feature (the LBC AI
planning service named above), and is not used for advertising, sale to
data brokers, or credit decisions.

## Your choices

- Decline or revoke "Grant page access" — the agent can still open and
  search tabs, but cannot click/type/read on other sites.
- Use the Stop button to halt a task immediately; decline the approval
  dialog to prevent any risky action.
- Sign out of lbchub.site to disable AI planning; simple tasks then run
  locally.
- Uninstall the extension at any time to remove it and its local log.

## Changes

If our data practices change, we will update this policy and, where
required, notify users through the extension listing or lbchub.site before
the change takes effect.


**Planner authentication (v2.0.1):** smart-planning requests are made
from your open lbchub.site tab (content-script bridge) so your existing
lbchub.site sign-in can authenticate them. Your session token is read
transiently in that page context, sent only to lbchub.site, and is never
stored in, or returned to, the extension. If no lbchub.site tab is open or
you are signed out, the panel says so and built-in local control runs.
