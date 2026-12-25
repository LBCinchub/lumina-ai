import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectCodeFixIntent, parseGeneratedFix, diffSummary, handleCodeFix } from '../base44/shared/githubCodeFix.ts';

test('fix X in <repo> is detected; normal chat and connect are not hijacked', () => {
  const i = detectCodeFixIntent('fix the header color in LBCinchub/lumina-ai');
  assert.equal(i.repo, 'LBCinchub/lumina-ai');
  assert.match(i.task, /fix the header color/);
  assert.equal(detectCodeFixIntent('fix the login bug on github').repo, null);
  assert.equal(detectCodeFixIntent('fix my resume please'), null);
  assert.equal(detectCodeFixIntent('how do I fix a div in CSS?'), null);
  assert.equal(detectCodeFixIntent('reconnect github'), null);
  assert.equal(detectCodeFixIntent('check my github'), null);
});

test('generated fix validation rejects bad shapes, duplicates, oversize', () => {
  assert.match(parseGeneratedFix('not json').error, /not valid JSON/);
  assert.match(parseGeneratedFix({ title: 'x', files: [{ path: 'a.js', content: 'y' }] }).error, /title/);
  assert.match(parseGeneratedFix({ title: 'Good title', files: [] }).error, /no file/);
  assert.match(parseGeneratedFix({ title: 'Good title', files: [{ path: 'a.js', content: '1' }, { path: 'a.js', content: '2' }] }).error, /duplicate/);
  const ok = parseGeneratedFix({ title: 'Fix header', plan: ['edit css'], files: [{ path: 'a.css', content: 'x{}', summary: 'color' }] });
  assert.equal(ok.fix.files[0].path, 'a.css');
});

test('diff summary counts added/removed and new files', () => {
  assert.deepEqual(diffSummary('a\nb\nc', 'a\nB\nc\nd'), { is_new: false, added: 2, removed: 1 });
  assert.deepEqual(diffSummary(null, 'x\ny'), { is_new: true, added: 2, removed: 0 });
  assert.deepEqual(diffSummary('same', 'same'), { is_new: false, added: 0, removed: 0 });
});

function fakes({ token = 'tok', aiFix } = {}) {
  const calls = { fetch: [], audit: [], confirm: 0, ai: 0 };
  const fileB64 = Buffer.from('color: red;\n').toString('base64');
  const deps = {
    db: {}, user: { email: 'owner@example.com' },
    isAllowedRepo: (r) => /^LBCinchub\//i.test(r),
    validateRelease: () => null,
    releaseHash: async () => 'abcdef0123456789',
    issueConfirmation: async () => { calls.confirm++; return 'confirm-token'; },
    writeAudit: async (_db, a) => { calls.audit.push(a); },
    getToken: async () => token,
    fetchFn: async (url, opts = {}) => {
      calls.fetch.push([opts.method || 'GET', url]);
      const body = url.endsWith('/repos/LBCinchub/lumina-ai') ? { default_branch: 'main' }
        : url.includes('/git/trees/') ? { tree: [{ type: 'blob', path: 'src/a.css', size: 12 }] }
        : url.includes('/contents/') ? { content: fileB64 }
        : {};
      return { ok: true, status: 200, json: async () => body };
    },
    invokeAi: async (params) => {
      calls.ai++;
      if (params.prompt.includes('Pick at most')) return { paths: ['src/a.css'] };
      return aiFix ?? {
        title: 'Fix header color', description: 'Blue header', plan: ['Change color'],
        files: [{ path: 'src/a.css', content: 'color: blue;\n', summary: 'red to blue' }],
      };
    },
  };
  return { deps, calls };
}

test('happy path: plan + diff, token issued, GitHub only read (no write before approval)', async () => {
  const { deps, calls } = fakes();
  const out = await handleCodeFix({ repo: 'LBCinchub/lumina-ai', task: 'fix header color' }, deps);
  assert.match(out.content, /nothing is pushed yet/);
  assert.match(out.content, /\+1 \/ -1/);
  assert.match(out.content, /never written directly/);
  assert.equal(out.github_fix.confirmation_token, 'confirm-token');
  assert.equal(out.github_fix.base, 'main');
  assert.equal(out.github_fix.files[0].content, 'color: blue;\n');
  assert.ok(calls.fetch.every(([m]) => m === 'GET'), 'no GitHub write before approval');
  assert.equal(calls.confirm, 1);
});

test('honest failures: no repo, disallowed repo, not connected, bad AI, no-op — no token', async () => {
  let f = fakes();
  let out = await handleCodeFix({ repo: null, task: 'fix x' }, f.deps);
  assert.match(out.content, /which repo/); assert.equal(out.github_fix, null);

  f = fakes();
  out = await handleCodeFix({ repo: 'evil/repo', task: 'fix x' }, f.deps);
  assert.match(out.content, /not in the allowed repo list/); assert.equal(f.calls.ai, 0); assert.equal(f.calls.confirm, 0);

  f = fakes({ token: null });
  out = await handleCodeFix({ repo: 'LBCinchub/lumina-ai', task: 'fix x' }, f.deps);
  assert.match(out.content, /not connected/); assert.equal(f.calls.ai, 0); assert.equal(f.calls.confirm, 0);

  f = fakes({ aiFix: 'garbage' });
  out = await handleCodeFix({ repo: 'LBCinchub/lumina-ai', task: 'fix x' }, f.deps);
  assert.match(out.content, /could not prepare/); assert.equal(f.calls.confirm, 0);

  f = fakes({ aiFix: { title: 'No change', files: [{ path: 'src/a.css', content: 'color: red;\n' }] } });
  out = await handleCodeFix({ repo: 'LBCinchub/lumina-ai', task: 'fix x' }, f.deps);
  assert.match(out.content, /no actual change/); assert.equal(f.calls.confirm, 0);
  assert.ok(f.calls.fetch.every(([m]) => m === 'GET'));
});
