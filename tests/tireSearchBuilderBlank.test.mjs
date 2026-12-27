import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs';
import { parseSearchIntent, parseBrowserIntent, isFrameBlockedUrl } from '../src/lib/webBrowser.js';
import { isBlankHtml } from '../src/lib/buildPreview.js';
import { consumePromptParam } from '../src/lib/buildPrompt.js';
const ls = await import('../base44/shared/liveSearch.ts');
const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('TIRE SEARCH: natural phrasings are live-search intent', () => {
  assert.equal(parseSearchIntent('search tire prices in Toronto').query, 'tire prices in Toronto');
  assert.ok(parseSearchIntent('what are tire prices in Ottawa? cite sources'));
  assert.equal(parseSearchIntent('find winter tires near Kanata').query, 'winter tires near Kanata');
  assert.equal(parseSearchIntent('search my notes for tires'), null);
  assert.equal(parseSearchIntent('build an online shop for tires'), null);
  assert.equal(parseBrowserIntent('search tire prices Ottawa').query, 'tire prices Ottawa');
});

test('TIRE SEARCH: prices/search auto-live-search without toggle; build/greeting do not', () => {
  assert.equal(ls.shouldLiveSearch('tire prices in Toronto', false), true);
  assert.equal(ls.shouldLiveSearch('search tire prices in Toronto', false), true);
  assert.equal(ls.shouldLiveSearch('all-weather tire prices in Toronto', false), true);
  assert.equal(ls.isWeatherQuery('all-weather tire prices in Toronto'), false);
  assert.equal(ls.shouldLiveSearch('build an online shop for tires with prices', false), false);
  assert.equal(ls.shouldLiveSearch('hi', false), false);
  assert.equal(ls.shouldLiveSearch('how are you', false), false);
});

test('TIRE SEARCH: lite/bing-html providers parse; relaxed pass rescues city-less snippets', async () => {
  const lite = ls.parseDuckDuckGoLite('<a class="result-link" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fshop.example%2Ftires">Tire prices</a><td class="result-snippet">winter tire prices compared</td>');
  assert.equal(lite[0].url, 'https://shop.example/tires');
  const bing = ls.parseBingHtml('<li class="b_algo"><h2><a href="https://guide.example/tires">Winter tire price guide</a></h2><p>winter tire prices in Toronto compared</p></li>');
  assert.equal(bing[0].url, 'https://guide.example/tires');
  // Strict filter needs every topical term; relaxed keeps topic+half.
  const fetchFn = async (url) => ({ ok: true, text: async () => String(url).includes('lite.')
    ? '<a class="result-link" href="https://shop.example/tires">Winter tire prices</a><td class="result-snippet">winter tire prices compared, installation included</td>'
    : '' });
  const found = await ls.hostedLiveSearch('winter tire prices Toronto', fetchFn);
  assert.ok(found.some(s => s.url === 'https://shop.example/tires'));
  assert.deepEqual(ls.filterRelaxedSources('weather in Toronto', [{ title: 'Toronto', url: 'https://a.example/', snippet: 'x' }]), []);
});

test('EMBEDDED PANEL: search engines are frame-blocked, panel server-reads instead of blank iframe', () => {
  assert.equal(isFrameBlockedUrl('https://html.duckduckgo.com/html/?q=tire+prices'), true);
  assert.equal(isFrameBlockedUrl('https://www.google.com/search?q=x'), true);
  assert.equal(isFrameBlockedUrl('https://example.com'), false);
  const b = read('src/components/chat/BrowserPanel.jsx');
  assert.ok(b.includes('isFrameBlockedUrl'));
  assert.ok(b.includes('!frameBlocked'));
  assert.ok(b.includes('serverRead(url)'));
});

test('EMBEDDED BUILDER: blank html never previews; visible section guaranteed', () => {
  assert.equal(isBlankHtml('<html><head><title>x</title></head><body></body></html>'), true);
  assert.equal(isBlankHtml('<html><body><script>var x=1</script></body></html>'), true);
  assert.equal(isBlankHtml('<body><h1>Tire Shop</h1><p>Shop tires by size, compare prices, book installation.</p></body>'), false);
  const pp = read('src/components/build/PreviewPane.jsx');
  assert.ok(pp.includes('isBlankHtml'));
  assert.ok(pp.includes('ensureVisible'));
  assert.ok(pp.includes('min-h-[320px]'));
  const ob = read('base44/functions/orchestrateBuild/entry.ts');
  assert.ok(ob.includes('hasVisibleContent'));
  assert.ok(ob.includes('blank page'));
});

test('REVIEWER: linked prompt never auto-runs, is cleared, confirms into fresh project', () => {
  // Consumed once + removed from URL: refresh/back cannot re-offer it.
  const { prompt, next } = consumePromptParam(new URLSearchParams('prompt=Build+a+tire+shop&x=1'));
  assert.equal(prompt, 'Build a tire shop');
  assert.equal(next.has('prompt'), false);
  assert.equal(next.get('x'), '1');
  assert.equal(consumePromptParam(new URLSearchParams('')).prompt, null);
  assert.equal(consumePromptParam(new URLSearchParams('prompt=%20%20')).prompt, null);
  const build = read('src/pages/Build.jsx');
  assert.ok(!build.includes('autoRanRef')); // no URL auto-run (external link trigger)
  assert.ok(build.includes('pendingPrompt'));
  assert.ok(build.includes('Build in new project'));
  assert.ok(build.includes('confirmPendingPrompt'));
  assert.ok(build.includes('send(prompt, { fresh: true })'));
  assert.ok(build.includes("setSearchParams(consumePromptParam(searchParams).next, { replace: true })"));
  // Fresh isolation: restored project id/html/messages are not reused.
  assert.ok(build.includes('const saveProjectId = fresh ? null : activeProjectId'));
  assert.ok(build.includes('const baseHTML = fresh ? null : latestHTML'));
  assert.ok(build.includes('const baseMessages = fresh ? [] : messages'));
  assert.ok(build.includes('current_html: baseHTML'));
  assert.ok(build.includes('BuildProject.update(saveProjectId, attempt)')); // build save never targets restored id when fresh
});
