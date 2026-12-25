# GitHub connect in LBC Ultra

Goal: ask LBC Ultra on lbchub.site "check my github" / "show my PRs" and get
your real GitHub — never a Google search. Fixing code goes through the
existing governed release flow (fresh branch + pull request, explicit
approval, never auto-merge, base branch never written directly).

## Already existed (kept, not rebuilt)
- Base44 app-user GitHub connector `69e9a63841ece86c3a6ac789` (OAuth handled
  by Base44; token server-side only, never browser/extension).
- `/github` page: connect / disconnect / status (`githubConnectionStatus`).
- `githubGetFile`, `githubListPRs`, `githubPushCode`, `githubRelease`
  (governed branch+PR) + `base44/shared/security.ts` allowlists.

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
