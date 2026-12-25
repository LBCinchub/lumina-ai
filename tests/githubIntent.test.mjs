import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGitHubIntent, formatGitHubSummary, invokeGitHubOverview, GITHUB_REQUIRED_SCOPES } from '../src/lib/githubIntent.js';

test('check my github is a GitHub check, never a search', () => {
  assert.deepEqual(parseGitHubIntent('check my github'), { kind: 'github', action: 'check', repo: null });
  assert.equal(parseGitHubIntent('CHECK MY GIT HUB').action, 'check');
  assert.equal(parseGitHubIntent('open github').action, 'open');
  assert.equal(parseGitHubIntent('connect my github').action, 'connect');
  assert.equal(parseGitHubIntent('reconnect github').action, 'connect');
  assert.equal(parseGitHubIntent('show my pull requests on github').action, 'prs');
  assert.equal(parseGitHubIntent('list my github repos').action, 'repos');
  const fix = parseGitHubIntent('fix LBCinchub/lumina-ai on github');
  assert.equal(fix.action, 'fix'); assert.equal(fix.repo, 'LBCinchub/lumina-ai');
});
test('explicit search and non-github stay out', () => {
  assert.equal(parseGitHubIntent('search for github pricing'), null);
  assert.equal(parseGitHubIntent('hey'), null);
  assert.equal(parseGitHubIntent('open youtube'), null);
});
test('summary: missing, needs_reconnect, unknown, connected are distinct', () => {
  assert.match(formatGitHubSummary({ connected: false, state: 'missing' }), /not connected/);
  const nr = formatGitHubSummary({ connected: false, state: 'needs_reconnect', reason: 'missing_repo_scope', scopes: [] });
  assert.match(nr, /needs reconnecting/); assert.match(nr, /public-data/); assert.doesNotMatch(nr, /^GitHub connected/);
  assert.match(formatGitHubSummary({ connected: false, state: 'unknown', error: 'GitHub 502' }), /could not confirm/);
  const s = formatGitHubSummary({ connected: true, login: 'LBCinchub', can_write: true, repos: [{ full_name: 'LBCinchub/lumina-ai' }], prs: [{ repo: 'LBCinchub/lumina-ai', number: 44, title: 'Proper' }] });
  assert.match(s, /confirmed by GitHub/); assert.match(s, /#44/);
  assert.match(formatGitHubSummary({ connected: true, login: 'x', can_write: false, repos: [], prs: [] }), /Read-only/);
});
test('invoke extracts needs_reconnect payload from rejected invoke (no masking)', async () => {
  const data = await invokeGitHubOverview(async () => { const e = new Error('502'); e.response = { data: { connected: false, state: 'needs_reconnect', reason: 'unauthorized' } }; throw e; });
  assert.equal(data.state, 'needs_reconnect');
  const ok = await invokeGitHubOverview(async () => ({ data: { connected: true, login: 'LBCinchub' } }));
  assert.equal(ok.connected, true);
});
test('required scopes are real OAuth scopes, not a repo URL', () => {
  assert.deepEqual(GITHUB_REQUIRED_SCOPES, ['repo', 'read:user']);
});

test('forbidden/rate_limited never claim public-data-only', () => {
  const f = formatGitHubSummary({ connected: false, state: 'unknown', reason: 'forbidden', scopes: [], error: 'Request forbidden by administrative rules' });
  assert.doesNotMatch(f, /public-data/); assert.match(f, /could not confirm/);
  const rl = formatGitHubSummary({ connected: false, state: 'unknown', reason: 'rate_limited', scopes: [] });
  assert.match(rl, /rate-limited/); assert.doesNotMatch(rl, /public-data/);
  const nr = formatGitHubSummary({ connected: false, state: 'needs_reconnect', reason: 'unauthorized', scopes: [], error: 'Bad credentials' });
  assert.match(nr, /needs reconnecting/); assert.doesNotMatch(nr, /public-data/);
});
