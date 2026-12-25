import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

// Read-only GitHub overview for the CALLER's own app-user connection.
// Token is fetched and used server-side only; never returned to browser
// or extension. Replaces ad-hoc per-page GitHub reads for chat/browser
// "check my github" — one path, safe metadata only.
// Writes stay in the existing governed githubRelease flow (branch + PR,
// explicit approval, never auto-merge).
const CONNECTOR_ID = '69e9a63841ece86c3a6ac789';
const GH = 'https://api.github.com';

export default async function (req: Request) {
  const base44 = createClientFromRequest(req);
  let user = null;
  try { user = await base44.auth.me(); } catch (_) {}
  if (!user) return Response.json({ error: 'Unauthorized', state: 'signed_out' }, { status: 401 });

  let accessToken = '';
  try {
    const conn = await base44.asServiceRole.connectors.getCurrentAppUserConnection(CONNECTOR_ID);
    accessToken = conn?.accessToken || '';
  } catch (_) {}
  if (!accessToken) return Response.json({ connected: false, state: 'missing' });

  const headers = { Authorization: `Bearer ${accessToken}`, Accept: 'application/vnd.github+json' };
  const get = async (path: string) => {
    const r = await fetch(GH + path, { headers, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`GitHub ${r.status} on ${path}`);
    return r.json();
  };
  try {
    const [me, repos] = await Promise.all([
      get('/user'),
      get('/user/repos?per_page=30&sort=updated&type=all'),
    ]);
    const safeRepos = (Array.isArray(repos) ? repos : []).map((r: any) => ({
      full_name: r.full_name, html_url: r.html_url, private: !!r.private,
      open_issues_count: r.open_issues_count || 0, updated_at: r.updated_at,
      default_branch: r.default_branch,
    }));
    const prLists = await Promise.all(
      safeRepos.filter(r => r.open_issues_count > 0).slice(0, 15).map(async (repo) => {
        try {
          const prs = await get(`/repos/${repo.full_name}/pulls?state=open&per_page=20`);
          return (Array.isArray(prs) ? prs : []).map((pr: any) => ({
            number: pr.number, title: pr.title, repo: repo.full_name,
            url: pr.html_url, draft: !!pr.draft, updated_at: pr.updated_at,
            user: pr.user?.login || null,
          }));
        } catch (_) { return []; }
      }),
    );
    const prs = prLists.flat().sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
    return Response.json({
      connected: true, state: 'connected', login: me?.login || null,
      repos: safeRepos, prs, total_prs: prs.length,
    });
  } catch (e: any) {
    return Response.json({ connected: false, state: 'needs_reconnect', error: String(e?.message || e).slice(0, 300) }, { status: 502 });
  }
}
