import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../'+p, import.meta.url), 'utf8');
test('chat and composer use full available width, not max-w-4xl', () => {
  const c = read('src/pages/Converse.jsx');
  assert.equal((c.match(/max-w-\[1180px\]/g)||[]).length, 2);
  assert.doesNotMatch(c, /max-w-4xl/);
});
test('sidebars do not squeeze chat on xl screens', () => {
  assert.match(read('src/components/layout/AppShell.jsx'), /w-52 lg:w-56 xl:w-60/);
  assert.match(read('src/components/chat/ChatSidebar.jsx'), /hidden 2xl:flex w-\[248px\]/);
});
test('root fills viewport', () => {
  assert.match(read('src/index.css'), /html,body,#root\{width:100%;min-width:0;min-height:100dvh\}/);
});
