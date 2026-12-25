import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { GITHUB_CONNECTOR_ID } from '../../shared/security.ts';
import { githubHeaders, parseOAuthScopes, classifyGitHubUser, githubDiagnostics } from '../../shared/githubApi.ts';

// Read-only GitHub overview for the CALLER's own app-user connection.
// ONE truth: connected=true only when GitHub /user confirms the account
// AND the grant carries repo scope (when OAuth scopes are reported).
// Classification lives in shared/githubApi.ts: a 403 is GitHub refusing
// the request (missing User-Agent — now always sent — rate limit, org/IP
// rules), NOT proof of a public-data-only grant; that case is 200 with
// empty X-OAuth-Scopes (missing_repo_scope). Partial failures degrade
// with a warning. Token server-side only; diagnostics never include it.
// Writes stay in governed githubRelease (branch+PR, approval, no auto-merge).
const GH = 'https://api.github.com';

export default async function (req: Request) {
  const base44 = createClientFromRequest(req);
  let user = null;
  try { user = await base44.auth.me(); } catch (_) {}
  if (!user) return Response.json({ connected: false, state: 'signed_out', error: 'Unauthorized' }, { status: 401 });

  let accessToken = '';
  try {
    const conn = await base44.asServiceRole.connectors.getCurrentAppUserConnection(GITHUB_CONNECTOR_ID);
    accessToken = conn?.accessToken || '';
  } catch (_) {
    return Response.json({ connected: false, state: 'unknown', reason: 'lookup_failed', error: 'Could not look up the saved GitHub connection.' });
  }
  if (!accessToken) return Response.json({ connected: false, state: 'missing', diagnostics: githubDiagnostics({ hasToken: false }) });

  const headers = githubHeaders(accessToken);
  const get = async (path: string) => {
    const r = await fetch(GH + path, { headers, signal: AbortSignal.timeout(15000) });
    let data: any = null;
    try { data = await r.json(); } catch (_) {}
    return {
      ok: r.ok, status: r.status, data,
      scopes: parseOAuthScopes(r.headers.get('x-oauth-scopes')),
      rateRemaining: r.headers.get('x-ratelimit-remaining'),
      retryAfter: r.headers.get('retry-after'),
    };
  };

  let meRes;
  try { meRes = await get('/user'); } catch (e: any) {
    return Response.json({ connected: false, state: 'unknown', reason: 'network', error: String(e?.message || e).slice(0, 200) });
  }
  const scopes = meRes.scopes;
  const login = meRes.data?.login || null;
  const c = classifyGitHubUser({
    status: meRes.status, login, scopes,
    rateRemaining: meRes.rateRemaining, retryAfter: meRes.retryAfter,
    message: meRes.data?.message,
  });
  const diagnostics = githubDiagnostics({
    hasToken: true, status: meRes.status, scopes,
    rateRemaining: meRes.rateRemaining, message: meRes.data?.message,
  });
  if (c.state !== 'connected') {
    return Response.json({
      connected: false, verified: c.verified, state: c.state, reason: c.reason,
      login: c.verified ? login : null, scopes, can_write: c.can_write, diagnostics,
      error: c.reason === 'missing_repo_scope'
        ? 'Grant has no repo scope (public data only). Set Base44 GitHub connector scopes to "repo read:user", then reconnect.'
        : c.reason === 'rate_limited'
          ? 'GitHub rate-limited the check; reconnecting will not help. Wait a few minutes and re-check.'
          : String(meRes.data?.message || `GitHub ${meRes.status} on /user`).slice(0, 200),
    });
  }
  const canWrite = c.can_write;

  let warning = null;
  let safeRepos: any[] = [];
  try {
    const reposRes = await get('/user/repos?per_page=30&sort=updated&type=all');
    if (!reposRes.ok) throw new Error(`GitHub ${reposRes.status} listing repos`);
    safeRepos = (Array.isArray(reposRes.data) ? reposRes.data : []).map((r: any) => ({
      full_name: r.full_name, html_url: r.html_url, private: !!r.private,
      open_issues_count: r.open_issues_count || 0, updated_at: r.updated_at,
      default_branch: r.default_branch,
    }));
  } catch (e: any) {
    warning = `Account confirmed, but listing repos failed (${String(e?.message || e).slice(0, 120)}). Try again shortly.`;
  }
  const prLists = await Promise.all(
    safeRepos.filter(r => r.open_issues_count > 0).slice(0, 15).map(async (repo) => {
      try {
        const prsRes = await get(`/repos/${repo.full_name}/pulls?state=open&per_page=20`);
        if (!prsRes.ok) return [];
        return (Array.isArray(prsRes.data) ? prsRes.data : []).map((pr: any) => ({
          number: pr.number, title: pr.title, repo: repo.full_name,
          url: pr.html_url, draft: !!pr.draft, updated_at: pr.updated_at,
          user: pr.user?.login || null,
        }));
      } catch (_) { return []; }
    }),
  );
  const prs = prLists.flat().sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
  return Response.json({
    connected: true, verified: true, state: 'connected', login,
    scopes, can_write: canWrite, warning, repos: safeRepos, prs, total_prs: prs.length, diagnostics,
  });
}
