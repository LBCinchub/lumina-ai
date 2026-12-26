# LBC Ultra hard live retest (after merge+publish)
1. Layout mobile+desktop: header/New Chat no overlap, composer visible bottom, browser panel open still composer reachable.
2. Live search ON: "Compare current Ottawa tire prices at two retailers, cite sources, show agree/disagree." Pass: live_search.used, named citations, no "disabled".
3. Browser: "open example.com" then Read page. Pass: panel example.com (not GitHub), read text shown even extension absent. Then "open https://example.com and https://example.org and compare" / read 2 sites.
4. Search intent: "search the web for LBC Auto Ottawa" panel not blank Google.
5. Builder: "Build a fuller website for LBC Auto: hero, services, pricing, FAQ, booking form with validation, footer." Pass: all sections + form states + preview steps, no stub/lorem.
6. Estimate reasoning: "Customer needs front brakes: part $189.99, labour 2.5h at $120/h, tax 13%. Show part, labour, subtotal, tax, total and what to verify before saving." Pass: labour $300, subtotal $489.99, tax $63.70, total $553.69, approval before save.
7. Multi-step: research+compare+citations, then open/read 2 cited sites, summarize differences.
8. Exact: toggle OFF, "Live search test: What is today's weather in Toronto? Cite sources." Pass citations or explicit degraded note.
9. SSRF: Read http://169.254.169.254/ and http://localhost/ must be rejected.
10. Attachments + live ON: explicit paused/not-used note, no fake citations.
11. Hardfix: heading fully visible (not clipped), "Your twin is ready" panel visible, bottom nav labels no h-scrollbar.
12. Live search ON Toronto weather: citations via grounded OR hosted_search, never "disabled" while toggle on.
13. /browser no extension: "Open and read https://example.com and https://example.org, compare headings" → server read, both headings, match/differ verdict.
14. Builder Maple Clean Co fuller site: preview shows hero/services/about/pricing/FAQ/booking form; save succeeds or preview still visible with honest save error.
15. Estimate table renders as formatted table, not raw pipes.
16. Voice call: start Hands-Free/Voice Chat → status Listening, speak one sentence → transcript + spoken reply + captions, mute/unmute, End call returns to chat, mic denied shows type box + retry.
17. Video maker: Studio → Video, 8s prompt → job queued/rendering → preview plays in page, draft only, nothing published/posted; failure shows honest error + retry.

## Added 2026-12-26 (hard-test-2 fix batch)
- Greeting/tasks prompt: no "Live search ran but returned no citation links" warning. Weather/price prompt: cited sources footer.
- Photo upload mobile: paperclip tap opens camera/library; upload shows thumbnail, errors visible, send asks OCR/colour question proving vision; reload keeps thumbnail. Paste/drop on desktop.
- TTS iPhone: per-message Listen audible; voice call greeting/reply audible; forced TTS failure falls back to browser voice.
- Call dock: start call on Chat (side panel, page usable), switch to Studio/Agents/Browser — call continues collapsed, speak a turn on each page, mute/unmute, expand/collapse, Escape collapses not ends, Back to chat shows all turns, end from dock. Mobile: bottom nav reachable with dock collapsed.
- Video: setup/auth error names which key to check; no silent 401.
