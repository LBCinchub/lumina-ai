# Chrome Web Store listing — LBC Ultra — Browser Agent

Copy-paste source for the Developer Dashboard. Nothing here is submitted yet.

## Store listing fields

- **Name** (from manifest, 25/75 chars): `LBC Ultra — Browser Agent`
- **Summary** (from manifest description, 75/132 chars):
  `LBC Ultra side-panel agent: chat, voice, and approved tasks in your Chrome.`
- **Category**: Productivity
- **Language**: English
- **Homepage URL**: https://lbchub.site
- **Support URL**: https://lbchub.site  *(confirm a support page/email before submitting)*
- **Privacy policy URL**: *(must be a public URL hosting `PRIVACY.md` — see CHECKLIST.md)*

## Detailed description

LBC Ultra is your AI agent in Chrome's side panel. Ask in plain words — by
typing or voice — and LBC Ultra does the browsing work for you, in your own
Chrome, under your control:

- Open and search websites, read and summarize pages
- Click, type, fill forms, and scroll, step by step
- Works from the side panel (click the toolbar icon; it stays with you on any tab) or your LBC chat on lbchub.site
- Approval first: LBC Ultra always asks before anything risky — submit,
  login, purchase, send, delete, book, pay, or confirm
- A visible status log shows every step, and the Stop button ends a task
  immediately
- Only lbchub.site (or the extension's own side panel) can command the
  extension. Other websites cannot.
- Page access on other sites is optional and granted by you in Chrome. Until
  you grant it, the agent can only open and search tabs.
- No passwords or API keys are stored in or sent by the extension. Smart
  planning runs on lbchub.site after you sign in there; if you are signed
  out or offline, the panel says so plainly and simple tasks still run
  with built-in local browser control (known sites open directly;
  search only when you ask to search).

Examples: "open example.com, then read the page" · "search winter tires
Ottawa, then summarize" · "open the booking page, then click Book
Appointment, then read the page" (you approve the click first).

An lbchub.site account is required for AI planning features. Basic
open/search/read tasks work without signing in.

## Single-purpose statement (dashboard "single purpose" field)

LBC Ultra — Browser Agent has a single purpose: letting the user ask the
LBC AI assistant to perform browsing tasks (open, search, read, click, type,
scroll, fill) in the user's own Chrome, from the extension side panel
or from lbchub.site, with explicit user approval before risky actions.
Every permission and feature exists only to carry out those user-requested
browser tasks and show their status.

## Reviewer test instructions (dashboard notes field)

1. Install the extension and pin the LBC Ultra icon.
2. Click the icon → "Open LBC Ultra side panel".
3. Signed-out test (no account needed): type `open example.com, then read
   the page` and press "Do it". A tab opens and the page title/text appear
   in the panel log. Press Stop during a task to see it halt.
4. Click/type/read on other sites needs page access: click "Grant page
   access" in the side panel and approve Chrome's permission
   prompt, then try `open example.com, then click More information, then
   read the page`.
5. AI planning test: sign in at https://lbchub.site with the test account
   provided in the dashboard notes *(add test credentials before
   submitting — do not commit them to this repo)*, then ask the side panel
   a question about the current page, e.g. "summarize this page".
6. Risky-action approval: ask it to click a button labelled e.g. "Buy" or
   "Submit" on a test page — a Chrome confirm dialog asks for approval
   before the click happens. Declining stops the task.
