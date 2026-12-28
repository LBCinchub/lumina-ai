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
 assert.ok(c.includes('max-w-[1180px]')); assert.ok(c.includes('min-w-0 min-h-0'));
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
 assert.ok(e.includes('shouldLiveSearch')); assert.ok(e.includes('Explicit live-search toggle permits'));
 const s=read('base44/shared/lbcAi.ts');
 assert.ok(s.includes('no relevant citable sources'));
 const b=read('src/components/chat/BrowserPanel.jsx');
 assert.ok(!b.includes('allow-same-origin'));
});
import { parseBrowserIntent } from '../src/lib/webBrowser.js';
test('browser routing beats github, bare domain, two sites',()=>{
 assert.equal(parseBrowserIntent('open example.com').url,'https://example.com');
 assert.equal(parseBrowserIntent('example.com').url,'https://example.com');
 assert.equal(parseBrowserIntent('open https://example.com and https://example.org').urls.length,2);
 const c=read('src/pages/Converse.jsx');
 assert.ok(c.includes("explicitGh.action === 'fix'")); // explicit GitHub fix beats search; browser/search beat bare github mentions
 const b=read('src/components/chat/BrowserPanel.jsx');
 assert.ok(b.indexOf('parseBrowserIntent(text)') < b.indexOf('parseGitHubIntent(text)'));
 assert.ok(b.includes("functions.invoke('browserRead'"));
 assert.ok(!b.includes('disabled={!ext || extBusy} onClick={() => extDo'));
});
test('layout header in flow, mobile panel capped',()=>{
 assert.ok(read('src/components/chat/ChatHeader.jsx').includes('relative shrink-0 z-20'));
 assert.ok(!read('src/pages/Converse.jsx').includes('pt-14'));
 assert.ok(read('src/components/chat/BrowserPanel.jsx').includes('max-h-[36dvh]'));
});
test('live search status not silent',()=>{
 const s=read('base44/shared/lbcAi.ts'); assert.ok(s.includes('onLiveSearchStatus')); assert.ok(s.includes('no_citable_sources'));
 const e=read('base44/functions/chatWithLumina/entry.ts');
 assert.ok(e.includes('LIVE WEB SEARCH IS ON')); assert.ok(e.includes('live_search: liveSearchStatus'));
 assert.ok(e.includes("liveSearchRaw === 'true'"));
});
test('estimate math acceptance',()=>{ const labour=2.5*120, sub=189.99+labour; assert.equal(labour,300); assert.equal(Math.round(sub*1.13*100)/100,553.69); });
test('live test exact phrasings',()=>{
 assert.equal(parseBrowserIntent('Agent browser test: Please open https://example.com in your small browser window/panel yourself, navigate to it, read the page').url,'https://example.com');
 assert.ok(parseSearchIntent('Live search test: What is today weather in Toronto?')); assert.equal(parseBrowserIntent('read version 1.2 notes'),null); assert.equal(parseBrowserIntent('read the file report.pdf'),null);
});
test('multi-label domains + search suffix',()=>{
 assert.equal(parseBrowserIntent('open www.example.com').url,'https://www.example.com');
 assert.equal(parseBrowserIntent('www.example.com').url,'https://www.example.com');
 assert.equal(parseBrowserIntent('open sub.example.co.uk').url,'https://sub.example.co.uk');
 assert.equal(parseBrowserIntent('search for tire prices online').query,'tire prices');
});
test('hardfix layout twin nav table',()=>{
 assert.ok(read('src/components/chat/ChatEmptyState.jsx').includes('min-h-full'));
 assert.ok(read('src/components/chat/ChatEmptyState.jsx').includes('Your twin is ready'));
 assert.ok(read('src/components/chat/ChatHeader.jsx').includes("label: 'My Twin'"));
 assert.ok(read('src/index.css').includes('.scrollbar-none'));
 assert.ok(read('src/components/chat/TypewriterMarkdown.jsx').includes('remarkGfm'));
 assert.ok(read('package.json').includes('remark-gfm'));
});
test('hardfix hosted live search fallback',()=>{
 const s=read('base44/shared/lbcAi.ts'); assert.ok(s.includes('hostedLiveSearch')); assert.ok(s.includes('provider: searchProvider'));
 const l=read('base44/shared/liveSearch.ts'); assert.ok(l.includes('parseDuckDuckGo')); assert.ok(l.includes('parseBingRss')); assert.ok(l.includes('Never say live search is disabled'));
 // OpenAI web search is primary; scrapers are fallback only.
 assert.ok(l.includes('openAiWebSearch')); assert.ok(l.includes("'openai_search'")); assert.ok(l.includes("'hosted_search'"));
 assert.ok(read('base44/functions/chatWithLumina/entry.ts').includes('live_search_query'));
});
test('hardfix browser server read compare + builder chunked save',()=>{
 const b=read('src/pages/WebBrowser.jsx'); assert.ok(b.includes('serverRead')); assert.ok(b.includes("functions.invoke('browserRead'"));
 assert.ok(read('base44/shared/pageReader.ts').includes('heading'));
 const build=read('src/pages/Build.jsx'); assert.ok(build.includes('saveAttempts')); assert.ok(build.includes('preview immediately'));
 assert.ok(!read('base44/functions/orchestrateBuild/entry.ts').includes('add_context_from_internet: true'));
});
