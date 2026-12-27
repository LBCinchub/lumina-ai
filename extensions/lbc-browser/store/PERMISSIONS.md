# Permission justifications & data-use disclosures

Paste into the Developer Dashboard "Privacy practices" tab. Based on a code
audit of `extensions/lbc-browser/` (v2.1.0) on 2026-12-24.

## Permission justifications

- **activeTab** — Lets the agent read/act on the tab the user is currently
  viewing when the user invokes the extension (side panel), e.g.
  "read this page", without standing access to all tabs.
- **tabs** — The agent opens new tabs for user-requested sites/searches,
  navigates the task tab, waits for pages to finish loading, and finds the
  active tab. Tab URLs/titles are used to run and report the task the user
  asked for (status log), not for tracking.
- **scripting** — Required to perform the user-requested actions inside a
  page: read visible page text, click elements, type/fill fields, scroll,
  and show the approval confirm dialog before risky actions. Scripts are
  fixed functions bundled in the extension; no code is fetched or evaluated
  from the network.
- **storage** — Stores only the local task status log (last 60 entries:
  timestamps, step labels, URLs opened, page titles read) and a
  running/stopped flag in `chrome.storage.local`, so the side panel
  can show task progress. Nothing is synced or sent anywhere by this
  storage.
- **sidePanel** — The main interface is a Chrome side panel where the user
  chats/types/speaks tasks and sees results and the Stop control.
- **Host permission: https://lbchub.site/\* and https://www.lbchub.site/\***
  — The content-script bridge runs only on lbchub.site so the user's LBC
  chat there can send tasks to the extension and receive results, and the
  planner request is sent to lbchub.site. No other site can command the
  extension.
- **Optional host permission: <all_urls>** — Only requested at runtime when
  the user taps the 👁 vision toggle, because Chrome's `captureVisibleTab`
  screenshot API requires `<all_urls>` (or a fresh activeTab toolbar click);
  `https://*/*` alone does not satisfy it. Used only to screenshot the
  visible tab the user asked the agent to see; never the desktop/other apps,
  skipped on password pages, revocable anytime.
- **Optional host permissions: https://\*/\* and http://\*/\*** — Only
  requested at runtime, from a user click on "Grant page access", and only
  so the agent can click/type/read on the arbitrary websites the user asks
  it to work on (the user chooses the sites by giving the task; the agent
  cannot know them in advance). If the user declines, the extension still
  works for open/search. Users can revoke this in chrome://extensions at
  any time. Risky actions (submit/login/purchase/send/delete/book/pay/
  confirm) additionally require a per-action approval dialog, and a Stop
  button halts tasks immediately.

## Remote code

No. All JavaScript is bundled in the extension package. The server returns
only JSON data (a reply string and a list of task steps); step types are
validated against a fixed allowlist (`open, search, click, type, fill,
scroll, read, wait`) and length-capped in `planner.js` before anything
runs. No `eval`, no remotely hosted scripts, no obfuscated code.

## Data-use disclosure (what actually happens)

Data the extension handles, and where it goes:

1. **Task text** the user types/speaks in the side panel is sent (max 4,000
   chars, with the user's lbchub.site sign-in cookie) to
   `https://lbchub.site/functions/lbcExtensionPlan` to plan the task, and
   from there to the LBC AI planning service (owner's OpenAI LBC Ultra agent, LBC AI API fallback) for the model response. Side-panel tasks and
   signed-out/offline tasks are parsed locally and send nothing.
2. **Page content** (title, URL, up to ~6,000 chars of visible text) is
   included in that planning request only when the user's task refers to
   the current page ("this page", "here", "summarize"). "Read page" results
   (title, URL, up to 8,000 chars) are returned to the side panel, or
   to the user's own lbchub.site chat when requested from there.
3. **Voice input** uses Chrome's built-in Web Speech API
   (`SpeechRecognition`, en-CA) when the user clicks Voice; audio handling
   is Chrome's, and only the resulting transcript is treated as task text.
4. **Local storage**: task log (last 60 entries) + running flag in
   `chrome.storage.local`. Not transmitted.
5. **No** analytics, advertising, tracking, sale of data, passwords, or API
   keys. The extension contains no secrets; planning authentication is the
   user's lbchub.site session cookie, checked server-side.

Suggested dashboard data categories: **Website content** (page text/title/
URL the user asks to read), **User activity** (task instructions and URLs
the user asks the agent to open), **Authentication information** (the
lbchub.site session cookie accompanies the planning request). Certify:
data is not sold, not used for purposes unrelated to the single purpose,
and not used to determine creditworthiness.

## Known review risks & mitigations

- Broad optional host permissions are the most likely review question; the
  justification above (user-granted at runtime, arbitrary user-chosen
  sites, approval gate, Stop, revocable) is the mitigation. If review
  pushes back, options are: request access per-origin for the current site
  only, or drop `http://*/*` and keep HTTPS only. Both change the grant
  flow and need a product decision — not done in this prep.
- AI-planned steps vs. MV3 remote-code policy is the highest technical
  review risk: Google prohibits interpreters executing complex commands
  fetched remotely, even as data, while allowing server-side operations
  and remote data/config. Mitigation already in code: a fixed, small
  action vocabulary (open/search/click/type/fill/scroll/read/wait), all
  execution logic bundled in the package, steps allowlist-sanitized and
  length-capped, risky steps approval-gated. Explain exactly that in the
  dashboard; if review still objects, the fallback is local-only planning
  (taskParser.js) with the server used only for chat replies — a product
  decision, not done in this prep.
- `tabs`/`activeTab` are not redundant here: host access to other sites is
  optional and may be declined, and tab open/navigate/load-wait plus
  current-tab reading must work before/without that grant.
- Reviewers need a working lbchub.site test account to verify AI planning;
  provide one in the dashboard notes (never in this repo).


**Planner authentication (v2.0.1):** smart-planning requests are made
from your open lbchub.site tab (content-script bridge) so your existing
lbchub.site sign-in can authenticate them. Your session token is read
transiently in that page context, sent only to lbchub.site, and is never
stored in, or returned to, the extension. If no lbchub.site tab is open or
you are signed out, the panel says so and built-in local control runs.


## v2.8.0 mouse control / task brain
No new permission. Mouse control is an in-page cursor overlay + dispatched pointer/mouse events under the existing scripting/host-access grant. The `debugger` permission is deliberately NOT requested. Task understanding/checklist is stored locally with the saved goal and sent to lbchub.site planner with the task.

## v2.9.0 tab discipline / persistent mouse
No new permission. Tab roles use the existing `tabs` permission; cursor
re-injection uses existing `scripting` + granted host access. Researched
price values are kept locally with the saved goal and sent to the
lbchub.site planner with the task, like the task checklist.
