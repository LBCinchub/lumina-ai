import { test } from 'node:test';
import assert from 'node:assert/strict';
import { githubHeaders, parseOAuthScopes, classifyGitHubUser } from '../base44/shared/githubApi.ts';

test('every GitHub request carries a User-Agent (GitHub 403s without one)', () => {
  const h = githubHeaders('tok');
  assert.match(h['User-Agent'], /LBC-Ultra/);
  assert.equal(h.Authorization, 'Bearer tok');
});

test('scopes header absent (null) is not empty (public-data-only)', () => {
  assert.equal(parseOAuthScopes(null), null);
  assert.deepEqual(parseOAuthScopes(''), []);
  assert.deepEqual(parseOAuthScopes('repo, read:user'), ['repo', 'read:user']);
});

test('connected only when /user confirms AND repo scope present', () => {
  assert.equal(classifyGitHubUser({ status: 200, login: 'LBCinchub', scopes: ['repo', 'read:user'] }).state, 'connected');
  const pub = classifyGitHubUser({ status: 200, login: 'LBCinchub', scopes: [] });
  assert.equal(pub.state, 'needs_reconnect'); assert.equal(pub.reason, 'missing_repo_scope'); assert.equal(pub.verified, true);
  // No scopes header (fine-grained/App token): unknown, not missing.
  assert.equal(classifyGitHubUser({ status: 200, login: 'x', scopes: null }).state, 'connected');
});

test('403 is never missing_repo_scope / public-data-only', () => {
  const f = classifyGitHubUser({ status: 403, scopes: [], message: 'Request forbidden by administrative rules. Please make sure your request has a User-Agent header.' });
  assert.equal(f.state, 'unknown'); assert.equal(f.reason, 'forbidden');
  const rl = classifyGitHubUser({ status: 403, scopes: [], rateRemaining: '0', message: 'API rate limit exceeded' });
  assert.equal(rl.state, 'unknown'); assert.equal(rl.reason, 'rate_limited');
  assert.equal(classifyGitHubUser({ status: 429, scopes: null }).reason, 'rate_limited');
});

test('401 stale/revoked token is needs_reconnect', () => {
  const c = classifyGitHubUser({ status: 401, scopes: [], message: 'Bad credentials' });
  assert.equal(c.state, 'needs_reconnect'); assert.equal(c.reason, 'unauthorized');
});
