// Behavioral regressions: weather diverted into deepSearch by citation
// phrasing, imprecise live search, and vision photo drops/denials.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const ls = await import('../base44/shared/liveSearch.ts');
const ct = await import('../base44/shared/chatTools.ts');
const lbc = await import('../base44/shared/lbcAi.ts');
const cit = await import('../base44/shared/citations.ts');

test('WEATHER: citation-only phrasing is not research intent', () => {
  for (const q of [
    'What is the weather in Toronto today? Cite sources with links.',
    'Toronto weather today with sources',
    'Find sources for Toronto weather',
    'weather in Toronto, cite your sources',
  ]) assert.equal(ct.detectResearchIntent(q), false, q);
  assert.equal(ct.detectResearchIntent('Deep research on EV battery recycling'), true);
  assert.equal(ct.detectResearchIntent('research whether rent control works'), true);
  assert.equal(ct.researchQuestion('Deep research on EV batteries. Cite sources.'), 'EV batteries');
  const entry = read('base44/functions/chatWithLumina/entry.ts');
  assert.match(entry, /wantsResearch = detectResearchIntent\(msgText\) && !\(liveWeb && isWeatherQuery\(msgText\)\)/);
});

test('WEATHER: clean query strips citation/date framing, keeps place', () => {
  assert.equal(
    ls.cleanSearchQuery('What is the weather in Toronto today, Saturday December 26, 2026? Cite your sources with links.'),
    'the weather in Toronto today');
  assert.equal(ls.weatherPlace('What is the weather in Toronto today? Cite sources'), 'Toronto');
});

test('SEARCH: word-boundary/stem precision, required topical terms', () => {
  const src = (title, url, snippet = '') => ({ title, url, snippet });
  // substring traps rejected; stem variants accepted
  let out = ls.filterRelevantSources('cat prices Toronto', [
    src('Catalog prices Toronto', 'https://a.example/1', 'catalogue'),
    src('Cat food price in Toronto', 'https://b.example/2', 'cat prices'),
  ]);
  assert.deepEqual(out.map(s => s.url), ['https://b.example/2']);
  // one shared topical word is not enough
  out = ls.filterRelevantSources('winter tire prices Toronto', [
    src('Winter festivals Toronto', 'https://a.example/1'),
    src('Winter tire price guide Toronto', 'https://b.example/2'),
  ]);
  assert.deepEqual(out.map(s => s.url), ['https://b.example/2']);
  // framing/stopwords do not become required terms
  out = ls.filterRelevantSources('please search for tire prices in Toronto and cite sources', [
    src('Tire prices Toronto', 'https://b.example/2'),
  ]);
  assert.equal(out.length, 1);
});

test('SEARCH: weather requires place phrase; no place degrades', async () => {
  const src = (title, url, snippet = '') => ({ title, url, snippet });
  assert.deepEqual(ls.filterRelevantSources('weather today', [
    src('Miami weather', 'https://a.example/1', 'sunny weather'),
  ]), []);
  const out = ls.filterRelevantSources('weather in New York', [
    src('New weather gear', 'https://a.example/1', 'yorkshire weather'),
    src('New York weather forecast', 'https://b.example/2'),
  ]);
  assert.deepEqual(out.map(s => s.url), ['https://b.example/2']);
  // hosted: no place -> no provider guess at any city
  let calls = 0;
  const found = await ls.hostedLiveSearch('weather today', async () => { calls++; throw new Error('down'); }, { timezone: 'UTC' });
  assert.deepEqual(found, []);
  assert.equal(calls, 0);
});

test('SEARCH: DDG+Bing merged and ranked, not first-provider-wins', async () => {
  const fetchFn = async (url) => {
    if (String(url).includes('duckduckgo')) return { ok: true, body: null, text: async () =>
      '<a class="result__a" href="https://weak.example/tires">Tires</a><a class="result__snippet" href="https://weak.example/tires">winter tire prices Toronto</a>' };
    return { ok: true, body: null, text: async () =>
      '<rss><channel><item><title>Winter tire prices Toronto guide</title><link>https://strong.example/guide</link><description>winter tire prices in Toronto compared</description></item></channel></rss>' };
  };
  const found = await ls.hostedLiveSearch('winter tire prices Toronto', fetchFn);
  assert.equal(found[0].url, 'https://strong.example/guide');
  assert.ok(found.some(s => s.url === 'https://weak.example/tires'));
});

test('SEARCH: date appended only for weather/news; toggle permits search prompts', () => {
  const now = Date.parse('2026-12-26T17:00:00Z');
  assert.equal(ls.rewriteSearchQuery('tire prices Toronto today', now), 'tire prices Toronto today');
  assert.match(ls.rewriteSearchQuery('Toronto news today', now), /December 26, 2026$/);
  assert.match(ls.rewriteSearchQuery('Toronto weather', now), /December 26, 2026$/);
  assert.equal(ls.needsLiveSearch('tire prices in Toronto'), true); // prices, not just price
  assert.equal(ls.shouldLiveSearch('tire prices in Toronto', true), true);
  assert.equal(ls.shouldLiveSearch('anything at all', true), false); // toggle permits, does not force, non-search prompts
  assert.equal(ls.shouldLiveSearch('tire prices in Toronto', false), false); // bare price respects off toggle; explicit search/cite auto-searches
  assert.equal(ls.shouldLiveSearch('Toronto weather', false), true);
  assert.equal(ls.shouldLiveSearch('hi', true), false);
});

test('SEARCH: deriveSearchQuery never returns instruction tail', () => {
  assert.equal(ls.deriveSearchQuery('You are a research agent.\nSub-question: EV battery prices in Canada\nReturn JSON with fields: answer, sources.'), 'EV battery prices in Canada');
  assert.equal(ls.deriveSearchQuery('SYS\nUser: Toronto weather cite sources\n\nRespond directly without prefixing your role name.'), 'Toronto weather');
  assert.equal(ls.deriveSearchQuery('Write a brief using live web sources.\nQuestion: rent prices in Ottawa'), 'rent prices in Ottawa');
  assert.equal(ls.deriveSearchQuery('whatever', 'tire prices Toronto. Cite sources with links.'), 'tire prices Toronto');
  const deep = read('base44/functions/deepSearch/entry.ts');
  assert.match(deep, /live_search_query: opts\.query/);
  assert.match(deep, /query: q,/);
});

test('SEARCH: citation validation demotes invented links only', () => {
  const sources = [{ title: 'Real', url: 'https://real.example/a' }];
  const out = cit.validateCitations('See [Real](https://real.example/a) and [Fake](https://fake.example/b).', sources);
  assert.match(out, /\[Real\]\(https:\/\/real\.example\/a\)/);
  assert.doesNotMatch(out, /fake\.example/);
  assert.match(out, /and Fake\./);
});

test('VISION: widened denial detector, no false positives on observations', () => {
  for (const t of [
    "I don't see any photo attached.",
    'No image was provided in this conversation.',
    'I am unable to view images.',
    "I haven't received a photo.",
    'The picture is not visible to me.',
    'Please upload it again so I can look.',
    'As a text-based model, I cannot view that.',
    '',
  ]) assert.equal(lbc.isVisionDenial(t), true, t);
  for (const t of [
    "I can't see any people in the photo; it shows an empty garage.",
    'The photo shows a red car with no visible damage.',
    'No photo ID is visible in the image.',
  ]) assert.equal(lbc.isVisionDenial(t), false, t);
});

test('VISION: capped byte reader enforces total cap', async () => {
  const stream = (chunks) => ({ body: { getReader: () => {
    let i = 0;
    return { read: async () => i < chunks.length ? { done: false, value: chunks[i++] } : { done: true },
             cancel: async () => {} };
  } } });
  const ok = await lbc.readCappedBytes(stream([new Uint8Array([1, 2]), new Uint8Array([3])]), 10);
  assert.deepEqual([...ok], [1, 2, 3]);
  assert.equal(await lbc.readCappedBytes(stream([new Uint8Array(8), new Uint8Array(8)]), 10), null);
  assert.ok(lbc.MAX_VISION_TOTAL_BYTES <= 5_000_000);
});

test('VISION: voice auto-submit carries attachments; follow-up resends last photo', () => {
  const composer = read('src/components/chat/Composer.jsx');
  assert.match(composer, /attachmentsRef/);
  assert.match(composer, /dispatchSubmit\(text, pending\)/);
  assert.doesNotMatch(composer, /onSubmitRef\.current\(text, \[\]\)/);
  const converse = read('src/pages/Converse.jsx');
  assert.match(converse, /lastInlineRef/);
  assert.match(converse, /refersToPhoto/);
  assert.match(converse, /inlineImages = lastInlineRef\.current\.images/);
});

test('VISION: photo gates delegation; research failure falls through; diagnostics', () => {
  const entry = read('base44/functions/chatWithLumina/entry.ts');
  assert.match(entry, /delegatedGoal = \(live_search \|\| hasPhoto\) \? null/);
  assert.match(entry, /researchFallthrough = wantsResearch && researchFailed && hasPhoto && !wantsEdit/);
  assert.match(entry, /wantsResearch && !researchFallthrough/);
  assert.match(entry, /onVisionStatus/);
  assert.match(entry, /vision: visionStatus/);
  assert.match(entry, /photoRefNote/);
  const ai = read('base44/shared/lbcAi.ts');
  assert.match(ai, /vision_used: images\.length > 0/);
  assert.doesNotMatch(ai, /integrations\.Core\.InvokeLLM\(/);
});
