import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { GITHUB_CONNECTOR_ID } from '../../shared/security.ts';

// Read-only GitHub overview for the CALLER's own app-user connection.
// ONE truth: connected=true only when GitHub /user confirms the account.
// Scopes come from X-OAuth-Scopes: a public-data-only grant (e.g. scope
// field set to a repo URL in Base44 connector settings) is reported as
// needs_reconnect, never as connected with empty repos. Partial failures
// (repos list down, account confirmed) degrade with a warning, not a 502
// that clients mask as "not connected". Token server-side only.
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
  if (!accessToken) return Response.json({ connected: false, state: 'missing' });

  const headers = { Authorization: `Bearer ${accessToken}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  const get = async (path: string) => {
    const r = await fetch(GH + path, { headers, signal: AbortSignal.timeout(15000) });
    const scopes = (r.headers.get('x-oauth-scopes') || '').split(',').map(s => s.trim()).filter(Boolean);
    let data: any = null;
    try { data = await r.json(); } catch (_) {}
    return { ok: r.ok, status: r.status, scopes, data };
  };

  let meRes;
  try { meRes = await get('/user'); } catch (e: any) {
    return Response.json({ connected: false, state: 'unknown', reason: 'network', error: String(e?.message || e).slice(0, 200) });
  }
  const scopes = meRes.scopes;
  const canWrite = scopes.includes('repo') || scopes.includes('public_repo');
  if (!meRes.ok || !meRes.data?.login) {
    return Response.json({
      connected: false, verified: false, state: 'needs_reconnect', scopes, can_write: canWrite,
      reason: meRes.status === 401 ? 'unauthorized' : meRes.status === 403 ? 'forbidden' : `http_${meRes.status}`,
      error: String(meRes.data?.message || `GitHub ${meRes.status} on /user`).slice(0, 200),
    });
  }
  if (!canWrite) {
    return Response.json({
      connected: false, verified: true, state: 'needs_reconnect', reason: 'missing_repo_scope',
      login: meRes.data.login, scopes, can_write: false,
      error: 'Grant has no repo scope (public data only). Set Base44 GitHub connector scopes to "repo read:user", then reconnect.',
    });
  }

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
    connected: true, verified: true, state: 'connected', login: meRes.data.login,
    scopes, can_write: canWrite, warning, repos: safeRepos, prs, total_prs: prs.length,
  });
}
