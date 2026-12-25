# Chrome Web Store submission checklist — LBC Ultra — Browser Agent

Preparation only. Nothing is submitted, published, or paid for until Julia
decides. Official sources: developer.chrome.com/docs/webstore/prepare,
/cws-dashboard-listing, /cws-dashboard-privacy, /cws-dashboard-distribution,
/register, /set-up-account, /review-process, and program policies
(user-data, limited-use, mv3-requirements).

## Package

- [x] Manifest V3, version 2.1.0 (supersedes 2.0.1 zip — upload 2.1.0), name 25/75 chars, description 75/132 chars
- [x] Icons 16/32/48/128 PNG in `icons/` + `action.default_icon`
      (existing LBC brand mark from `public/brand/`)
- [x] Submission zip: `manifest.json` at zip root, runtime files only
      (no tests, store docs, README, or secrets)
- [ ] Every re-upload must bump `version` in manifest.json and re-zip;
      manifest fields cannot be edited in the dashboard after upload

## Listing assets

- [x] Store icon 128×128 PNG (required)
- [ ] Screenshots (required, 1–5): 1280×800 or 640×400, square corners,
      full bleed, showing the real UI. Capture from Julia's Chrome after
      loading the extension: (1) side panel with a completed task + log,
      (2) side panel showing the live current tab, (3) approval dialog before a risky click, (4) lbchub.site
      chat showing "Extension connected". Do not use mockups.
- [x] Small promo tile 440×280 PNG (optional)
- [x] Marquee promo tile 1400×560 PNG (optional, generated locally)
- [x] Detailed description, summary, category, single-purpose statement
      (`LISTING.md`)

## Privacy practices tab

- [x] Permission justifications for every permission + host permissions
      (`PERMISSIONS.md`)
- [x] Remote-code answer: No — all JS bundled; server returns JSON data,
      step types allowlist-validated in `planner.js`
- [x] Data-use disclosures + certifications drafted (`PERMISSIONS.md`)
- [ ] Privacy policy hosted at a public URL and linked in the dashboard
      (publish `PRIVACY.md`, confirm contact email + effective date first).
      Required because the extension handles user data.
- [ ] Test account for reviewers in dashboard notes (lbchub.site sign-in
      for AI planning). Never commit credentials to this repo.
- [ ] Confirm lbchub.site planner + LBC AI API are up during review
      (server failure = "functionality not working" rejection)

## Account steps only Julia can do

- [ ] Register as a Chrome Web Store developer (one-time $5 fee) with the
      Google account that will own the listing
- [ ] Enable 2-Step Verification on that Google account (required to publish)
- [ ] Set publisher name ("Offered by") + verified contact email
- [ ] Declare Trader / Non-Trader status (EU DSA). Traders' legal name,
      phone, and address are shown publicly on the listing.
- [ ] Choose visibility: Public, Unlisted (anyone with link), or Private
      (trusted testers). Private/unlisted still go through review.
      Recommended first step: Private/trusted testers or Unlisted, test in
      real Chrome, then go Public.
- [ ] Final submit for review (most reviews finish within a few days;
      broad host permissions + new developer can take longer, up to a few
      weeks)

## Known review risks (see PERMISSIONS.md)

1. Broad optional host permissions (`https://*/*`, `http://*/*`) — granted
   only at runtime by user click; justify, or consider dropping
   `http://*/*` / per-site requests if review pushes back.
2. Server-planned steps vs. MV3 remote-code policy — fixed action
   vocabulary, all execution logic in-package, server returns data only.
3. `tabs`/`activeTab` alongside host permissions — needed before/without
   the optional grant; justified in PERMISSIONS.md.
