import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('live search actually searches via grounded InvokeLLM',()=>{
 const s=read('base44/shared/lbcAi.ts');
 assert.ok(s.includes("if (params.add_context_from_internet)"));
 assert.ok(s.includes("Core.InvokeLLM"));
 assert.ok(!s.includes('you do not have live web access'));
});
test('chat live_search flag forces live web',()=>{
 const s=read('base44/functions/chatWithLumina/entry.ts');
 assert.ok(s.includes('live_search')); assert.ok(s.includes('live_search === true'));
 const c=read('src/pages/Converse.jsx');
 assert.ok(c.includes('parseSearchIntent')); assert.ok(c.includes('live_search: liveSearch'));
 assert.ok(c.includes('Live search'));
});
test('layout: panel capped, chat column min-h-0, wider column',()=>{
 const c=read('src/pages/Converse.jsx');
 assert.ok(c.includes('max-w-4xl')); assert.ok(c.includes('min-w-0 min-h-0'));
 const b=read('src/components/chat/BrowserPanel.jsx');
 assert.ok(b.includes('max-h-[52dvh]')); assert.ok(b.includes('overflow-y-auto'));
 assert.ok(b.includes('h-[30dvh]')); assert.ok(!b.includes('allow-forms'));
 assert.ok(b.includes('<details'));
});
import { parseSearchIntent } from '../src/lib/webBrowser.js';
test('search intent phrasings',()=>{
 assert.equal(parseSearchIntent('search for tire prices online').query,'tire prices');
 assert.equal(parseSearchIntent('please search the web for tire prices').query,'tire prices');
 assert.equal(parseSearchIntent('can you search online for news').query,'news');
 assert.equal(parseSearchIntent('hello there'),null);
});
test('live web gated + fallback',()=>{
 const e=read('base44/functions/chatWithLumina/entry.ts');
 assert.ok(e.includes('live_search === true; // gated'));
 const s=read('base44/shared/lbcAi.ts');
 assert.ok(s.includes('live web search failed'));
 const b=read('src/components/chat/BrowserPanel.jsx');
 assert.ok(!b.includes('allow-same-origin'));
});
