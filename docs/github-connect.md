# GitHub connect in LBC Ultra

Goal: ask LBC Ultra on lbchub.site "check my github" / "show my PRs" and get
your real GitHub — never a Google search. Fixing code goes through the
existing governed release flow (fresh branch + pull request, explicit
approval, never auto-merge, base branch never written directly).

## Already existed (kept, not rebuilt)
- Base44 app-user GitHub connector `69e9a63841ece86c3a6ac789` (OAuth handled
  by Base44; token server-side only, never browser/extension).
- `/github` page: connect / disconnect / status (`githubConnectionStatus`).
- `githubGetFile`, `githubRelease` (governed branch+PR) +
  `base44/shared/security.ts` allowlists.

## Old code removed/replaced in this PR (don't mix old with new)
- `src/components/github/GitHubPanel.jsx` — unused duplicate connect UI
  (no imports anywhere; superseded by `src/pages/GitHub.jsx`). Deleted.
- Search-fallback mixing: GitHub intents are now routed BEFORE planner /
  preview search in `/browser` via `src/lib/githubIntent.js`, answered by
  the new read-only `githubOverview` function. "check my github" can no
  longer become a Google search from this page.
- Connector ID now has one browser-side home (`GITHUB_CONNECTOR_ID` in
  `githubIntent.js`); `/github` page uses it instead of its own copy.

## Not removed (risky/ambiguous — reported, not deleted)
- Server-side connector ID copies in `githubGetFile`, `githubListPRs`,
  `base44/shared/security.ts` — functions can't import the browser lib;
  consolidate into `base44/shared/` in a follow-up with function tests.
- `luminaPushCode`, `lbcDeployer`/`lbcDeployerV2`, `lbcOrchestrator(V2)` —
  possibly superseded duplicates, but may be wired in Base44 workflows
  not visible from the repo. Audit in Base44 before deleting.
- `githubListPRs` overlaps `githubOverview` PR listing; kept until callers
  are migrated, then delete.

## Setup the owner must do (cannot be done from code)
1. In Base44, confirm the GitHub connector (id above) has OAuth credentials
   configured (GitHub OAuth App client id/secret in connector settings —
   never in repo/chat). If "Connect GitHub" returns no URL, this is why.
2. Deploy this PR in Base44 (merge alone does not publish), including the
   new `githubOverview` function.
3. On lbchub.site sign in, open `/github`, tap **Connect GitHub**, approve
   on GitHub. Then `/browser` → "Check my GitHub" should list your repos
   and open PRs, and open github.com in your Chrome if the extension is on.
4. Writes: ask for a fix → LBC proposes branch/PR via `githubRelease`;
   you approve before anything is pushed; merging stays your click in GitHub.

## Limits of v1
- Read path (status/repos/open PRs) is wired end-to-end in this PR.
- Chat (non-/browser) dispatch and AI-generated code fixes still need the
  chat tool layer to call `githubOverview`/`githubRelease`; not in this PR.
- Live proof requires Base44 deploy + owner OAuth connect (above).


## High-level fix (post-live-test)
Live test found: `/github` said "Connected (GitHub Did Not Confirm The
Account)" with no repos, `/browser` said not connected. Root causes fixed:
- `githubConnectionStatus` counted any stored token as connected.
  Now connected=true ONLY when GitHub confirms the account — same truth
  as `githubOverview`, so pages cannot disagree.
- OAuth authorize scope was a repo URL => public-data-only grant.
  `githubOverview` now reads `X-OAuth-Scopes`; no `repo` scope =>
  `needs_reconnect (missing_repo_scope)`, never fake-connected.
- Clients masked function errors as "not connected"
  (`.catch(() => null)`). Now payloads are extracted and shown honestly.
- "Open GitHub" now opens github.com; "check/fix" go to the account.
  Chat (Converse) and chat BrowserPanel dispatch GitHub intents too.
  Every /browser GitHub attempt is recorded in the task log.
- `/github` uses the shared `appUserConnect` handoff; Reconnect drops
  the old grant first so scope upgrades actually re-ask.

### Removed old duplicates (don't mix old with new)
- `src/components/github/PullRequestList.jsx` (unused, zero imports)
  and its sole backend `base44/functions/githubListPRs` — superseded
  by `githubOverview`.
- `base44/functions/luminaPushCode` — byte-duplicate of
  `githubPushCode` minus comments, no callers in repo.
- Duplicate connector-ID copies in `githubOverview`/`githubGetFile`
  now import the one server home (`base44/shared/security.ts`).

### Owner step that code cannot do (exact)
Base44 Dashboard -> Integrations/Connectors -> GitHub connector
`69e9a63841ece86c3a6ac789` -> set OAuth scopes to exactly:
`repo read:user` (NOT a repo URL). Callback URL on the GitHub OAuth
app must stay `https://lbchub.site/api/external-auth/callback`.
Then deploy, open lbchub.site/github, tap **Reconnect GitHub**,
approve. Verify: page shows "Connected as <login> — confirmed by
GitHub" with repos/PRs, and /browser "check my github" lists them.

## Reconnect-still-forbidden fix (post PR #46 live test)
After scopes were set to `repo read:user` and Reconnect showed the
GitHub authorize page + callback "Success!", /github still said
"needs reconnecting (forbidden) — only has public-data access".
Audit findings:
- That wording was impossible for an old public-data token: it returns
  200 on /user with empty X-OAuth-Scopes (missing_repo_scope). A 403
  means GitHub refused the request itself.
- No GitHub request sent a User-Agent; GitHub requires one and 403s
  without it. Base44 functions do not add one. All GitHub calls now go
  through `base44/shared/githubApi.ts` (UA + classification).
- 403/429 rate limits now report unknown/rate_limited (reconnect will
  not help); other 403s surface GitHub's own message in diagnostics;
  only missing_repo_scope claims public-data-only.
- Reconnect no longer swallows disconnectAppUser failure (connecting on
  top of the old grant left the stale token), and polls the check for
  ~15s after the popup closes so callback storage lag is not read as
  failure. Status probe now also requires repo scope, matching overview.
- If it still fails after deploy, /github shows "GitHub said: … (HTTP
  …)" and overview returns safe diagnostics (has_token, github_status,
  scopes, rate_remaining, github_message — never the token). A 401
  there means Base44 still holds a stale/revoked token: disconnect in
  Base44 workspace connector settings, then Reconnect.


## Chat code-push (fix X in <repo>)
In the main chat (Converse): "fix <what> in LBCinchub/<repo>".
- Server (`base44/shared/githubCodeFix.ts`, wired in `chatWithLumina`,
  founder/admin only — same gate as `githubRelease`) reads the repo via
  the ONE existing connector `69e9a63841ece86c3a6ac789` (no new
  connection is ever created), AI picks files, reads them, generates the
  change, and replies with plan + per-file diff summary (+/- lines).
- Nothing is written at that point. The reply carries the exact payload
  plus the same single-use, expiring, hash-bound confirmation token
  `githubRelease` phase 1 issues. **Approve & open pull request** in
  chat sends payload+token to the existing `githubRelease`, which opens
  a fresh `lbc-release/*` branch + PR into the repo's default branch.
  Base is never written; nothing auto-merges. Cancel discards locally.
- Honest failures (no repo named, repo not allowlisted, GitHub not
  connected, GitHub/AI error, no-op change) say so and issue no token.
- Removed old duplicate first: `base44/functions/githubPushCode`
  (direct commit, defaulted to `main`, zero callers) — deleted so the
  governed branch+PR path is the only chat write path. `executeGitHubCommit`
  stays in security.ts: `syncBuildProject`/`pushTemplatesBackup` still use it.
- Limits: max 5 files, 200k chars/file generated, 60k chars/file read,
  approval expires in 15 minutes. Live proof needs Base44 deploy of
  `chatWithLumina` (shared modules bundle per function) + connected GitHub.
