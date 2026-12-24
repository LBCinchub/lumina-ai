# LBC Browser — Chrome extension for lbchub.site

Gives the LBC AI agent on **lbchub.site** access to your Chrome: open tabs,
search, read pages, and do tasks you ask in plain words
(open / search / click / type / scroll / read / summarize / fill form).
**Approval first** before submit / login / purchase / send. Stop button anytime.
No secrets are stored or sent. Only lbchub.site pages can command it.

## Install (2 minutes, no store needed)
1. Download this folder as a zip (GitHub: Code → Download ZIP, or zip just
   `extensions/lbc-browser/`), then unzip it.
   Zip it yourself: `cd extensions && zip -r lbc-browser.zip lbc-browser`
2. In Chrome open `chrome://extensions`
3. Turn on **Developer mode** (top right)
4. Click **Load unpacked** and choose the `lbc-browser` folder
   (the one containing `manifest.json`)
5. Pin **LBC Browser** to the toolbar, open https://lbchub.site → Chat →
   "open your browser" → you should see **Extension connected ✓**
6. First click/type/read task: click the LBC icon → **Grant page access**
   so Chrome allows the agent on the sites you approve.

## Use
- In chat: "open hajwheels.com in Chrome", "read that page",
  "open hajwheels.com, then click Book Appointment, then read the page"
- Or click the extension icon and type the task in the popup.
- Status log shows every step; **Stop** ends the task.

## Permissions (minimal)
`activeTab, tabs, scripting, storage, sidePanel` + host access only to lbchub.site.
Page access on other sites is optional and granted by you in the popup.

## LBC Ultra side panel (v2)
Click LBC icon → **Open LBC Ultra side panel**. Chat/voice tasks, planner via
lbchub.site (sign in there first; no keys in extension), read/click/type/
scroll/search/open, approval before submit/login/purchase/send, Stop + logs.
Install zip: `cd extensions && zip -r lbc-ultra-browser.zip lbc-browser`
then chrome://extensions → Developer mode → Load unpacked (unzipped folder).
