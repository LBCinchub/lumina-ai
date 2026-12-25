// Shared GitHub API request + response classification for LBC Ultra.
// One place for headers and for turning a GitHub /user response into an
// honest connection state, so status, overview and the write path agree.
//
// Live bug this fixes: after a successful OAuth reconnect (repo+read:user
// approved, callback "Success!"), /github still said
// "needs reconnecting (forbidden) — only has public-data access".
// That message was wrong twice over:
//  1. Requests sent no User-Agent. GitHub's API REQUIRES a valid
//     User-Agent and answers 403 ("Request forbidden by administrative
//     rules…") without one — Base44's function runtime does not add one.
//  2. A 403 was classified needs_reconnect/forbidden and the client then
//     claimed "public-data only" from the empty scopes header. An old
//     public-data-only token does NOT 403 on /user — it returns 200 with
//     empty X-OAuth-Scopes (missing_repo_scope). A 403 means GitHub
//     rejected the request itself (missing UA, rate limit, abuse
//     detection, org/IP rules) or the stored token is stale/revoked in a
//     way GitHub reports as forbidden. Reconnecting alone does not fix a
//     rate limit, so it must not be reported as needs_reconnect.

export const GITHUB_USER_AGENT = 'LBC-Ultra/1.0 (+https://lbchub.site)';

export function githubHeaders(token: string, extra: Record<string, string> = {}) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': GITHUB_USER_AGENT,
    ...extra,
  };
}

// X-OAuth-Scopes: header ABSENT (null) != header present-but-empty ([]).
// Absent happens for fine-grained/App tokens, which carry no OAuth scopes;
// empty means an OAuth grant with no scopes (public data only). Only the
// empty case proves missing repo scope.
export function parseOAuthScopes(headerValue: string | null | undefined): string[] | null {
  if (headerValue == null) return null;
  return String(headerValue).split(',').map((s) => s.trim()).filter(Boolean);
}

export function hasRepoScope(scopes: string[] | null): boolean | null {
  if (scopes == null) return null; // unknown, not "no"
  return scopes.includes('repo') || scopes.includes('public_repo');
}

// Classify a GET /user response. Input is plain data so it is testable
// without a live token. Returns { state, reason, verified, can_write }.
// state: connected | needs_reconnect | unknown.
export function classifyGitHubUser({ status, login, scopes, rateRemaining, retryAfter, message }: any) {
  const canWrite = hasRepoScope(scopes ?? null);
  const msg = String(message || '');
  if (status === 200 && login) {
    if (canWrite === false) {
      return { state: 'needs_reconnect', reason: 'missing_repo_scope', verified: true, can_write: false };
    }
    return { state: 'connected', reason: null, verified: true, can_write: canWrite };
  }
  if (status === 401) {
    // Stored token rejected outright: stale, revoked, or replaced grant
    // never landed in Base44. A fresh reconnect is the fix.
    return { state: 'needs_reconnect', reason: 'unauthorized', verified: false, can_write: canWrite };
  }
  const rateLimited =
    status === 429 ||
    (status === 403 && (String(rateRemaining) === '0' || !!retryAfter || /rate limit|abuse|secondary/i.test(msg)));
  if (rateLimited) {
    // Reconnecting will not help and would churn the grant; say so.
    return { state: 'unknown', reason: 'rate_limited', verified: false, can_write: canWrite };
  }
  if (status === 403) {
    // GitHub refused the request; the body message says why (org rules,
    // IP allowlist, token restrictions…). Surface it, never relabel it
    // as public-data-only.
    return { state: 'unknown', reason: 'forbidden', verified: false, can_write: canWrite };
  }
  return { state: 'unknown', reason: `http_${status}`, verified: false, can_write: canWrite };
}

// Safe diagnostics for support: never the token, only its presence and
// what GitHub said back.
export function githubDiagnostics({ hasToken, status, scopes, rateRemaining, message }: any) {
  return {
    has_token: !!hasToken,
    github_status: status ?? null,
    scopes: scopes ?? null,
    rate_remaining: rateRemaining ?? null,
    github_message: message ? String(message).slice(0, 200) : null,
  };
}
