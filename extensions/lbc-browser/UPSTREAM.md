# Upstream / engine status

**The engine in this folder is legacy.** It is the hand-rolled LBC Ultra
extension (monolith `background.js`, synthetic mouse, in-memory Stop/queue)
and it stays here, working and untouched, until its replacement is proven
live. Do not delete it, and do not add new agent features to it — bug fixes
that keep current users unblocked are the only changes it should still get.

## Replacement core

- **Nanobrowser** — Apache-2.0, TypeScript, MV3 side-panel browser agent
  (`chrome.debugger` + Puppeteer, multi-tab tab groups, Stop, Ask/Auto
  approval, attachments/vision, voice).
  Upstream: https://github.com/nanobrowser/nanobrowser
- **Fork:** to be created under the `LBCinchub` GitHub account
  (`LBCinchub/nanobrowser`). As of this writing the fork does **not**
  exist yet: the Muse GitHub App integration cannot fork repositories
  outside its installation (`403 Resource not accessible by integration`
  on `POST /repos/nanobrowser/nanobrowser/forks`), so the account owner
  creates the fork in the GitHub UI. When it exists, record here: fork
  URL, upstream commit it started from, and the date. Until then, do not
  claim a fork exists and do not create a placeholder repo with that name.
- **Own-site companion:** Alibaba **page-agent** (MIT, in-page DOM agent),
  https://github.com/alibaba/page-agent — for lbchub.site's own pages
  only, via the npm package wired to the LBC API, never the demo CDN.

Decision record, fix mapping, sequence, and gates:
[`docs/lbc-ultra-open-source-agent.md`](../../docs/lbc-ultra-open-source-agent.md).
Licence/attribution duties (Apache-2.0 modified-file marking + NOTICE,
MIT notices): [`THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md).

## When does legacy retire?

Only after the LBC-branded fork passes, in the user's Chrome:

1. the LBC Auto **estimate** test (market part price + labour hours ×
   LBC Auto rate researched in other tabs, filled back into the estimate,
   ready preview, approval before final),
2. a second real task (tire lookup/fill),
3. the **Stop** test, including after an MV3 service-worker restart,
4. the approval test (nothing final without the user's yes).

Until all four pass, this folder is the shipping extension and the fork is
an experiment. Retiring legacy is a separate, explicitly approved PR.
