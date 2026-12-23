import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs';
const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
test('panel wired to agent computer with approval + setup, no frontend secret', () => {
  const panel = read('src/components/chat/BrowserPanel.jsx');
  for (const k of ['Agent computer', 'Run on agent computer', 'Approve step', 'waiting_approval', 'Set up the agent computer'])
    assert.ok(panel.includes(k), k);
  const lib = read('src/lib/agentComputer.js');
  assert.ok(lib.includes("functions.invoke('lbcAgentComputer'"));
  assert.ok(lib.includes('planSteps'));
  assert.ok(!lib.match(/Bearer|LBC_API_KEY\s*=/));
});
test('proxy auth, secrets server-side, owner isolation header', () => {
  const fn = read('base44/functions/lbcAgentComputer/entry.ts');
  for (const k of ['auth.me', 'AGENT_COMPUTER_URL', 'LBC_API_KEY', 'X-LBC-Owner', 'secrets'])
    assert.ok(fn.includes(k), k);
});
