// Single GitHub intent path for LBC Ultra chat/browser.
// Replaces the old behaviour where "check my github" could degrade into a
// Google search (preview toBrowserUrl fallback / planner search step).
// GitHub intents are answered from the user's own connected GitHub account
// via the githubOverview Base44 function — token stays server-side, never
// in the browser or extension. Writes (branch/commit/PR/merge) are NOT
// dispatched from here; they stay in the existing governed release flow
// with explicit user approval.
export const GITHUB_CONNECTOR_ID = '69e9a63841ece86c3a6ac789';

const REPO_RE = /\b([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\b/;
export function parseGitHubIntent(input = '') {
  const text = String(input).trim().replace(/\s+/g, ' ');
  if (!/\bgit\s?hub\b/i.test(text) && !REPO_RE.test(text)) return null;
  // Explicit web search about GitHub stays a search.
  if (/^(search|google|look up)\b/i.test(text)) return null;
  const repoMatch = text.match(REPO_RE);
  const repo = repoMatch && !/github\.com/i.test(repoMatch[0]) ? `${repoMatch[1]}/${repoMatch[2]}` : null;
  if (/\b(connect|link|sign ?in|log ?in|authorize)\b/i.test(text)) return { kind: 'github', action: 'connect', repo };
  if (/\b(pull requests?|prs?)\b/i.test(text)) return { kind: 'github', action: 'prs', repo };
  if (/\bissues?\b/i.test(text)) return { kind: 'github', action: 'issues', repo };
  if (/\b(repos?|repositories|projects)\b/i.test(text)) return { kind: 'github', action: 'repos', repo };
  if (/\b(check|status|open|show|list|what|my|fix)\b/i.test(text) || repo) return { kind: 'github', action: 'check', repo };
  return { kind: 'github', action: 'check', repo };
}

export function formatGitHubSummary(data = {}) {
  if (data.state === 'missing' || data.connected === false) {
    return 'GitHub is not connected yet. Open the GitHub page and tap Connect GitHub — one sign-in, then I can check your repos and pull requests here.';
  }
  const lines = [`GitHub connected${data.login ? ` as ${data.login}` : ''}.`];
  const repos = Array.isArray(data.repos) ? data.repos : [];
  if (repos.length) lines.push(`Recent repos: ${repos.slice(0, 8).map(r => r.full_name).join(', ')}.`);
  const prs = Array.isArray(data.prs) ? data.prs : [];
  lines.push(prs.length
    ? `Open pull requests (${prs.length}): ${prs.slice(0, 8).map(p => `${p.repo} #${p.number} ${p.title}`).join(' · ')}`
    : 'No open pull requests found in your recent repos.');
  return lines.join(' ');
}
