import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGitHubIntent, formatGitHubSummary } from '../src/lib/githubIntent.js';

test('check my github is a GitHub check, never a search', () => {
  assert.deepEqual(parseGitHubIntent('check my github'), { kind: 'github', action: 'check', repo: null });
  assert.equal(parseGitHubIntent('CHECK MY GIT HUB').action, 'check');
  assert.equal(parseGitHubIntent('open github').action, 'check');
  assert.equal(parseGitHubIntent('connect my github').action, 'connect');
  assert.equal(parseGitHubIntent('show my pull requests on github').action, 'prs');
  assert.equal(parseGitHubIntent('list my github repos').action, 'repos');
  assert.equal(parseGitHubIntent('fix LBCinchub/lumina-ai on github').repo, 'LBCinchub/lumina-ai');
});
test('explicit search and non-github stay out', () => {
  assert.equal(parseGitHubIntent('search for github pricing'), null);
  assert.equal(parseGitHubIntent('hey'), null);
  assert.equal(parseGitHubIntent('open youtube'), null);
});
test('summary: not connected and connected', () => {
  assert.match(formatGitHubSummary({ connected: false, state: 'missing' }), /not connected/);
  const s = formatGitHubSummary({ connected: true, login: 'LBCinchub', repos: [{ full_name: 'LBCinchub/lumina-ai' }], prs: [{ repo: 'LBCinchub/lumina-ai', number: 44, title: 'Proper' }] });
  assert.match(s, /LBCinchub/); assert.match(s, /#44/);
});
