// Regression for the Base44 publish failure at 3601498: liveSearch.ts had an
// unbalanced nested try (timer declared inside the outer try, referenced in
// finally), so the module did not compile at all. String-matching tests
// passed it. This test actually imports (compiles) the module and exercises
// hostedLiveSearch, including the provider-fallback path through finally.
import test from 'node:test';
import assert from 'node:assert';

const liveSearch = await import('../base44/shared/liveSearch.ts');

test('liveSearch.ts compiles and exports its API', () => {
  for (const name of ['parseDuckDuckGo', 'parseBingRss', 'deriveSearchQuery', 'hostedLiveSearch', 'sourcesPromptBlock']) {
    assert.equal(typeof liveSearch[name], 'function', name);
  }
});

test('parsers and query derivation work', () => {
  const ddg = liveSearch.parseDuckDuckGo(
    '<a class="result__a" href="https://example.com/a">Example &amp; Co</a>' +
    '<a class="result__snippet" href="https://example.com/a">A snippet</a>',
  );
  assert.deepEqual(ddg, [{ title: 'Example & Co', url: 'https://example.com/a', snippet: 'A snippet' }]);

  const bing = liveSearch.parseBingRss(
    '<rss><channel><item><title>Bing Result</title><link>https://example.org/b</link>' +
    '<description>Other snippet</description></item></channel></rss>',
  );
  assert.deepEqual(bing, [{ title: 'Bing Result', url: 'https://example.org/b', snippet: 'Other snippet' }]);

  assert.equal(
    liveSearch.deriveSearchQuery('User: Live search test: Toronto weather please cite your sources').trim(),
    'Toronto weather',
  );
  assert.ok(liveSearch.sourcesPromptBlock(ddg).includes('https://example.com/a'));
});

test('hostedLiveSearch falls back to second provider when first fails', async () => {
  const calls = [];
  const fetchFn = async (url) => {
    calls.push(url);
    if (String(url).includes('open-meteo') || String(url).includes('duckduckgo')) throw new Error('provider down');
    return {
      ok: true,
      body: null,
      text: async () => '<rss><channel><item><title>Toronto weather fallback</title><link>https://example.net/c</link><description>Toronto forecast ok</description></item></channel></rss>',
    };
  };
  const found = await liveSearch.hostedLiveSearch('toronto weather', fetchFn);
  assert.equal(calls.length, 4); // Open-Meteo forecast (Toronto coords known, no geocode), Environment Canada, DDG, Bing
  assert.deepEqual(found, [{ title: 'Toronto weather fallback', url: 'https://example.net/c', snippet: 'Toronto forecast ok' }]);
});

test('hostedLiveSearch returns [] when every provider fails', async () => {
  const found = await liveSearch.hostedLiveSearch('x', async () => { throw new Error('down'); });
  assert.deepEqual(found, []);
});
