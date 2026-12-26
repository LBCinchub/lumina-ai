// Single GitHub intent + state path for LBC Ultra chat/browser.
// One truth everywhere: "connected" means GitHub itself confirmed the
// account (server probe of /user). A stored token alone, a public-data-only
// grant, or a failed probe is NEVER reported as connected — it is
// needs_reconnect with the exact next step. Token stays server-side.
export const GITHUB_CONNECTOR_ID = '69e9a63841ece86c3a6ac789';
// Scopes the Base44 GitHub connector must request (connector settings in
// Base44, not code): repo = read/write repos + PRs (fix flow), read:user =
// confirm account. A repo URL in the scope field grants public data only.
export const GITHUB_REQUIRED_SCOPES = ['repo', 'read:user'];

const REPO_RE = /\b([A-Za-z][A-Za-z0-9_.-]*)\/([A-Za-z][A-Za-z0-9_.-]*)\b/;
const NOT_REPO = new Set(['part','labour','labor','km','h','hr','and','or','per','customer','invoice','estimate']);
export function plausibleRepo(m){ return !!m && !NOT_REPO.has(m[1].toLowerCase()) && !NOT_REPO.has(m[2].toLowerCase()) && !/github\.com/i.test(m[0]); }
export function parseGitHubIntent(input = '') {
  const text = String(input).trim().replace(/\s+/g, ' ');
  // Another primary task wins: live search / estimate / weather / prices are
  // never a GitHub check just because they mention github or contain x/y.
  const explicitFix = /\b(fix|repair|edit|change|update|push|commit)\b/i.test(text) && (/\b[A-Za-z][\w.-]*\/[A-Za-z][\w.-]*\b/.test(text) || /\bon git\s?hub\b/i.test(text));
  if (!explicitFix && /\b(live search|search|google|look up|estimate|invoice|quote|weather|market price|price online|cite sources)\b/i.test(text)
      && !/^(check|open|connect|reconnect|show|list)\b[^.?!]{0,40}\bgit\s?hub\b\.?$/i.test(text)) return null;
  const repoMatch = text.match(REPO_RE);
  const repo = plausibleRepo(repoMatch) ? `${repoMatch[1]}/${repoMatch[2].replace(/[.,;:!?]+$/,'')}` : null;
  if (!/\bgit\s?hub\b/i.test(text) && !repo) return null;
  // Bare owner/repo with no github word needs a repo verb, else fall to chat.
  if (!/\bgit\s?hub\b/i.test(text) && !/\b(fix|repair|edit|change|update|push|commit|check|open|prs?|pull requests?|issues?|repos?)\b/i.test(text)) return null;
  if (/\b(connect|link|authorize|reconnect)\b/i.test(text) || /\b(sign|log) in\b/i.test(text)) return { kind: 'github', action: 'connect', repo };
  if (/^(open|go to|launch|show me)\s+(my\s+)?git\s?hub\.?(com)?$/i.test(text)) return { kind: 'github', action: 'open', repo };
  if (/\b(fix|repair|edit|change|update|push|commit)\b/i.test(text)) return { kind: 'github', action: 'fix', repo };
  if (/\b(pull requests?|prs?)\b/i.test(text)) return { kind: 'github', action: 'prs', repo };
  if (/\bissues?\b/i.test(text)) return { kind: 'github', action: 'issues', repo };
  if (/\b(repos?|repositories|projects)\b/i.test(text)) return { kind: 'github', action: 'repos', repo };
  return { kind: 'github', action: 'check', repo };
}

// Extract a function payload even when Base44 invoke rejects on non-2xx,
// so needs_reconnect/unknown is shown honestly, not masked as missing.
export function functionData(res, err) {
  return res?.data || err?.response?.data || err?.data || null;
}
export async function invokeGitHubOverview(invoke) {
  try {
    const res = await invoke('githubOverview', {});
    return functionData(res) || { connected: false, state: 'unknown', error: 'empty response' };
  } catch (err) {
    return functionData(null, err) || { connected: false, state: 'unknown', error: String(err?.message || err).slice(0, 200) };
  }
}

export function githubStateMessage(data = {}) {
  if (data.state === 'signed_out') return 'Sign in at lbchub.site first, then I can check your GitHub.';
  if (data.state === 'missing') return 'GitHub is not connected yet. Open the GitHub page and tap Connect GitHub — one sign-in, then I can check your repos and pull requests here.';
  if (data.state === 'needs_reconnect') {
    // Only missing_repo_scope proves public-data-only (GitHub confirmed the
    // account, scopes came back without repo). Never infer it from an
    // empty scopes list on a rejected request.
    if (data.reason === 'missing_repo_scope') {
      return 'GitHub needs reconnecting (missing_repo_scope): the saved grant only has public-data access, no repo scope. Open the GitHub page, tap Reconnect GitHub and approve repo access, then ask me again.';
    }
    return `GitHub needs reconnecting${data.reason ? ` (${data.reason})` : ''}: GitHub did not accept the saved grant${data.error ? ` — ${data.error}` : ''}. Open the GitHub page, tap Reconnect GitHub and approve repo access, then ask me again.`;
  }
  if (data.reason === 'rate_limited') {
    return 'GitHub rate-limited the check, so I could not confirm your connection. Reconnecting will not help — wait a few minutes and ask me again. Nothing was searched or changed.';
  }
  if (!data.connected) return `I could not confirm your GitHub connection${data.error ? ` (${data.error})` : ''}. Nothing was searched or changed — try again, or reconnect on the GitHub page.`;
  return null;
}

export function formatGitHubSummary(data = {}) {
  const stateMsg = githubStateMessage(data);
  if (stateMsg) return stateMsg;
  const lines = [`GitHub connected${data.login ? ` as ${data.login}` : ''} (confirmed by GitHub).`];
  if (data.can_write === false) lines.push('Read-only grant: reconnect with repo scope before I can push fixes or open pull requests.');
  if (data.warning) lines.push(data.warning);
  const repos = Array.isArray(data.repos) ? data.repos : [];
  if (repos.length) lines.push(`Recent repos: ${repos.slice(0, 8).map(r => r.full_name).join(', ')}.`);
  else if (!data.warning) lines.push('No repositories returned for this account.');
  const prs = Array.isArray(data.prs) ? data.prs : [];
  lines.push(prs.length
    ? `Open pull requests (${prs.length}): ${prs.slice(0, 8).map(p => `${p.repo} #${p.number} ${p.title}`).join(' · ')}`
    : 'No open pull requests found in your recent repos.');
  return lines.join(' ');
}
