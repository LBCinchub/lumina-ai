// OpenAI web search (primary) + direct OpenAI vision + vision stage
// capture. All provider calls are mocked — no live key, no network.
import test from 'node:test';
import assert from 'node:assert/strict';

const ls = await import('../base44/shared/liveSearch.ts');
const oa = await import('../base44/shared/openAiAgent.ts');
const lbc = await import('../base44/shared/lbcAi.ts');

const TIRE_TEXT =
  'Canadian Tire lists the 205/55R16 winter tire at $189.99 CAD in Toronto. ' +
  'Costco Canada lists a 205/55R16 winter tire at $174.99 CAD.';
function tirePayload() {
  const ctEnd = TIRE_TEXT.indexOf('Toronto.') + 'Toronto'.length;
  return {
    output: [
      { type: 'web_search_call', action: { type: 'search', sources: [
        { url: 'https://www.canadiantire.ca/en/pdp/winter-tire-205-55r16.html', title: 'Winter Tire 205/55R16' },
        { url: 'https://www.costco.ca/winter-tire-205-55r16.html', title: 'Costco Winter Tire' },
        { url: 'javascript:alert(1)', title: 'evil' },
      ] } },
      { type: 'message', role: 'assistant', content: [{
        type: 'output_text', text: TIRE_TEXT,
        annotations: [
          { type: 'url_citation', url: 'https://www.canadiantire.ca/en/pdp/winter-tire-205-55r16.html', title: 'Winter Tire 205/55R16 | Canadian Tire', start_index: 0, end_index: ctEnd },
          { type: 'url_citation', url: 'https://www.costco.ca/winter-tire-205-55r16.html', title: 'Costco 205/55R16 Winter Tire', start_index: ctEnd + 2, end_index: TIRE_TEXT.length },
        ],
      }] },
    ],
  };
}
const jsonRes = (payload, status = 200) => ({ ok: status < 300, status, json: async () => payload, text: async () => JSON.stringify(payload), body: null });

test('SEARCH: OpenAI payload parsing keeps only returned URLs, price in snippet', () => {
  const { text, sources } = oa.parseOpenAiSearchResponse(tirePayload());
  assert.equal(text, TIRE_TEXT);
  assert.equal(sources.length, 2); // deduped annotation+call sources, javascript: dropped
  assert.match(sources[0].snippet, /\$189\.99 CAD/);
  assert.doesNotMatch(sources[0].snippet, /174\.99/); // other retailer's price must not leak in
  assert.match(sources[0].title, /Canadian Tire/);
  assert.match(sources[1].snippet, /\$174\.99 CAD/);
  assert.doesNotMatch(sources[1].snippet, /189\.99/);
  assert.deepEqual(oa.parseOpenAiSearchResponse({ output: [] }).sources, []);
  assert.deepEqual(oa.parseOpenAiSearchResponse(null).sources, []);
});

test('SEARCH: openAiWebSearch request shape (Responses + web_search, bounded)', async () => {
  let seen;
  const fetchFn = async (url, init) => { seen = { url, init }; return jsonRes(tirePayload()); };
  const sources = await oa.openAiWebSearch('205/55R16 winter tire price Toronto', { fetchFn, env: { OPENAI_API_KEY: 'test-key' }, timeoutMs: 12345 });
  assert.equal(seen.url, 'https://api.openai.com/v1/responses');
  const body = JSON.parse(seen.init.body);
  assert.equal(body.model, 'gpt-6.3-astra');
  assert.equal(body.tools[0].type, 'web_search');
  assert.equal(body.tools[0].user_location.country, 'CA');
  assert.equal(body.tool_choice, 'required');
  assert.ok(seen.init.signal);
  assert.equal(sources.length, 2);
  // No key -> coded throw before any fetch, caller falls back.
  let calls = 0;
  await assert.rejects(
    oa.openAiWebSearch('tires', { fetchFn: async () => { calls++; }, env: {} }),
    (e) => e.code === 'openai_not_configured');
  assert.equal(calls, 0);
  // Provider failure -> coded throw with status, no key/prompt in message.
  await assert.rejects(
    oa.openAiWebSearch('tires', { fetchFn: async () => jsonRes({ error: { code: 'invalid_api_key' } }, 401), env: { OPENAI_API_KEY: 'test-key' } }),
    (e) => e.status === 401 && /openai_search_invalid_api_key/.test(e.code) && !/test-key/.test(e.message));
});

test('SEARCH: hostedLiveSearch uses OpenAI first for tire prices, scrapers untouched', async () => {
  const calls = [];
  let provider = '';
  const fetchFn = async (url, init) => {
    calls.push(String(url));
    if (String(url).includes('api.openai.com')) return jsonRes(tirePayload());
    throw new Error('scraper must not run when OpenAI search succeeds: ' + url);
  };
  const found = await ls.hostedLiveSearch(
    'search 205/55R16 winter tire prices Canadian Tire Costco Toronto cite sources',
    fetchFn, { openAiEnv: { OPENAI_API_KEY: 'test-key' }, onProvider: (p) => { provider = p; } });
  assert.equal(provider, 'openai_search');
  assert.equal(calls.length, 1);
  assert.equal(found.length, 2);
  assert.ok(found.some((s) => /\$189\.99 CAD/.test(s.snippet) && s.url.includes('canadiantire.ca')));
  assert.ok(found.some((s) => /\$174\.99 CAD/.test(s.snippet) && s.url.includes('costco.ca')));
  // Citation prompt block carries the prices + exact URLs for synthesis.
  const block = ls.sourcesPromptBlock(found);
  assert.match(block, /\$189\.99 CAD/);
  assert.match(block, /never invent a price/);
});

test('SEARCH: OpenAI failure falls back to scrapers; no key skips OpenAI', async () => {
  const scraper = async (url) => {
    if (String(url).includes('bing.com/search?format=rss')) return { ok: true, body: null, text: async () =>
      '<rss><channel><item><title>Winter tire prices Toronto</title><link>https://shop.example/tires</link><description>winter tire prices in Toronto</description></item></channel></rss>' };
    return { ok: false, status: 403, body: null, text: async () => '' };
  };
  let provider = '';
  const fetchFn = async (url, init) => String(url).includes('api.openai.com')
    ? jsonRes({ error: { code: 'server_error' } }, 500)
    : scraper(url);
  const found = await ls.hostedLiveSearch('winter tire prices Toronto', fetchFn,
    { openAiEnv: { OPENAI_API_KEY: 'test-key' }, onProvider: (p) => { provider = p; } });
  assert.equal(provider, 'hosted_search');
  assert.equal(found[0].url, 'https://shop.example/tires');

  const calls = [];
  const noKey = await ls.hostedLiveSearch('winter tire prices Toronto',
    async (url) => { calls.push(String(url)); return scraper(url); },
    { openAiEnv: {} });
  assert.equal(noKey.length, 1);
  assert.ok(!calls.some((u) => u.includes('api.openai.com')), calls.join(','));
});

test('SEARCH: tire-size spellings + retailer domains pass; wrong size rejected', () => {
  const src = (title, url, snippet = '') => ({ title, url, snippet });
  const out = ls.filterRelevantSources('205/55R16 winter tire prices Canadian Tire Costco Toronto', [
    src('Winter tire 205-55-16', 'https://www.canadiantire.ca/en/pdp/x.html', 'Toronto $189.99'),
    src('205/55 R16 winter tire', 'https://www.costco.ca/x.html', 'Toronto $174.99'),
    src('Winter tire 225/65R17', 'https://www.canadiantire.ca/en/pdp/y.html', 'Toronto $219.99'),
    src('Winter tire 205/55R16', 'https://random.example/x', 'Toronto $99.99'),
  ]);
  assert.deepEqual(out.map((s) => s.url).sort(), [
    'https://www.canadiantire.ca/en/pdp/x.html',
    'https://www.costco.ca/x.html',
  ]);
  assert.deepEqual(ls.tireSizeTerms('205/55R16 and 225-65-r17'), ['tiresize2055516', 'tiresize2256517']);
});

test('WEATHER: OpenAI search never hijacks weather (Toronto weekly + Ottawa)', async () => {
  const calls = [];
  const fetchFn = async (url) => {
    calls.push(String(url));
    if (String(url).includes('open-meteo')) return jsonRes({
      timezone: 'America/Toronto',
      current: { time: '2026-12-27T20:00', temperature_2m: -3, apparent_temperature: -8, relative_humidity_2m: 70, wind_speed_10m: 12, weather_code: 71 },
      daily: { time: ['2026-12-27', '2026-12-28'], weather_code: [71, 3], temperature_2m_max: [-1, 0], temperature_2m_min: [-6, -5], precipitation_probability_max: [40, 10] },
    });
    throw new Error('unexpected fetch: ' + url);
  };
  let provider = '';
  const found = await ls.hostedLiveSearch('weather in Toronto today and for next week', fetchFn,
    { openAiEnv: { OPENAI_API_KEY: 'test-key' }, timezone: 'America/Toronto', onProvider: (p) => { provider = p; } });
  assert.equal(found.length, 1);
  assert.match(found[0].url, /open-meteo/);
  assert.ok(!calls.some((u) => u.includes('api.openai.com')), calls.join(','));
  // Toggle semantics unchanged (PR #85).
  assert.equal(ls.shouldLiveSearch('hello', true), false);
  assert.equal(ls.shouldLiveSearch('tire prices in Toronto', false), false);
  assert.equal(ls.shouldLiveSearch('search tire prices in Toronto', false), true);
  // Provider narration about OpenAI is stripped like other leaks.
  assert.equal(ls.stripInternalLeaks('OpenAI search returned 500.\nTires cost $189.99 CAD.'), 'Tires cost $189.99 CAD.');
});

const PNG_1PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';

test('VISION: direct OpenAI stage answers when agent stage fails; stages captured', async () => {
  let visionStatus;
  const openaiFetch = async (url, init) => {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    const body = JSON.parse(init.body);
    assert.equal(body.model, 'gpt-6.3-astra');
    assert.equal(body.input[0].content[0].type, 'input_image');
    assert.match(body.input[0].content[0].image_url, /^data:image\/png;base64,/);
    return jsonRes({ output: [{ type: 'message', content: [{ type: 'output_text', text: 'The photo shows a red car in a garage.' }] }] });
  };
  const out = await lbc.invokeLbcAi({}, {
    prompt: 'What is in this photo?',
    inline_images: [PNG_1PX],
    openai_env: { OPENAI_API_KEY: 'test-key' },
    openai_fetch: openaiFetch,
    onVisionStatus: (s) => { visionStatus = s; },
  });
  assert.match(out, /red car in a garage/);
  assert.equal(visionStatus.provider, 'openai_direct');
  assert.equal(visionStatus.error_code, null);
  assert.deepEqual(visionStatus.stages.map((s) => [s.stage, s.outcome]), [
    ['agent', 'failed'],       // no key in test env for the agent stage
    ['openai_direct', 'ok'],
  ]);
  assert.ok(visionStatus.stages.every((s) => Number.isInteger(s.elapsed_ms)));
});

test('VISION: all stages failing preserves per-stage codes, honest could-not-read', async () => {
  let visionStatus;
  const realFetch = globalThis.fetch;
  const realDeno = globalThis.Deno;
  // LBC key present (mocked Deno env) so lbc_full + lbc_compact really
  // run; both fail with distinct HTTP statuses.
  globalThis.Deno = { env: { get: (n) => (n === 'LBC_API_KEY' ? 'test-lbc-key' : '') } };
  let lbcCalls = 0;
  globalThis.fetch = async (url) => {
    assert.match(String(url), /lbc-ai-api/);
    lbcCalls++;
    return jsonRes({ error: 'upstream down' }, lbcCalls === 1 ? 500 : 503);
  };
  try {
    const out = await lbc.invokeLbcAi({}, {
      prompt: 'What is in this photo?',
      inline_images: [PNG_1PX],
      openai_env: { OPENAI_API_KEY: 'test-key' },
      openai_fetch: async () => jsonRes({ error: { code: 'invalid_api_key' } }, 401),
      onVisionStatus: (s) => { visionStatus = s; },
    });
    assert.match(out, /could not read it clearly/);
  } finally {
    globalThis.fetch = realFetch;
    if (realDeno === undefined) delete globalThis.Deno; else globalThis.Deno = realDeno;
  }
  assert.equal(lbcCalls, 2);
  assert.equal(visionStatus.provider, 'none');
  // Every stage recorded, in order, with its own code/status — the
  // final error_code (compact) does not erase earlier stages.
  assert.deepEqual(visionStatus.stages.map((s) => [s.stage, s.outcome]), [
    ['agent', 'failed'],
    ['openai_direct', 'failed'],
    ['lbc_full', 'failed'],
    ['lbc_compact', 'failed'],
  ]);
  const direct = visionStatus.stages.find((s) => s.stage === 'openai_direct');
  assert.match(direct.error_code, /openai_vision_invalid_api_key/);
  assert.equal(direct.http_status, 401);
  assert.equal(visionStatus.stages.find((s) => s.stage === 'lbc_full').http_status, 500);
  assert.equal(visionStatus.stages.find((s) => s.stage === 'lbc_compact').http_status, 503);
  assert.equal(visionStatus.error_code, 'lbc_compact_http_503');
  // No image data / secret in diagnostics.
  assert.doesNotMatch(JSON.stringify(visionStatus), /base64|test-key|test-lbc-key/);
});

test('VISION: openAiVision shape + coded failures; deadline stage bounds', async () => {
  await assert.rejects(oa.openAiVision('hi', [], { env: { OPENAI_API_KEY: 'k' } }),
    (e) => e.code === 'openai_vision_no_image');
  await assert.rejects(
    oa.openAiVision('hi', [PNG_1PX], { env: {}, fetchFn: async () => { throw new Error('must not fetch'); } }),
    (e) => e.code === 'openai_not_configured');
  assert.equal(oa.extractResponsesText({ output_text: ' hello ' }), 'hello');
  // Stage budget: caps and reserves keep the 95s vision deadline.
  assert.equal(lbc.VISION_OVERALL_DEADLINE_MS, 95000);
  assert.equal(lbc.stageTimeout(35000, 95000, 35000), 35000);
  assert.equal(lbc.stageTimeout(25000, 20000, 18000), 0); // too little left: skip
  assert.equal(lbc.stageTimeout(20000, 10000, 0), 10000);
});

test('SEARCH: annotated price source survives cap behind 9 call-only sources', () => {
  const callSources = Array.from({ length: 9 }, (_, i) => ({ url: `https://call${i}.example/x`, title: `Call ${i}` }));
  const payload = { output: [
    { type: 'web_search_call', action: { sources: callSources } },
    { type: 'message', content: [{ type: 'output_text', text: 'The tire is $189.99 CAD.',
      annotations: [{ type: 'url_citation', url: 'https://www.canadiantire.ca/tire', title: 'CT tire', start_index: 0, end_index: 22 }] }] },
  ] };
  const { sources } = oa.parseOpenAiSearchResponse(payload);
  assert.equal(sources.length, 8);
  assert.equal(sources[0].url, 'https://www.canadiantire.ca/tire');
  assert.match(sources[0].snippet, /\$189\.99/);
});

test('SEARCH: retailer host boundaries + adjacent name phrase (negatives)', () => {
  const src = (title, url, snippet = '') => ({ title, url, snippet });
  const q = '205/55R16 winter tire prices Costco Amazon Toronto';
  const out = ls.filterRelevantSources(q, [
    src('Winter tire 205/55R16 Toronto', 'https://notcostco.example/x', 'Toronto winter tire 205/55R16'),
    src('Winter tire 205/55R16 Toronto', 'https://s3.amazonaws.com/x', 'Toronto winter tire 205/55R16'),
    src('Winter tire 205/55R16 Toronto', 'https://www.costco.ca/x', 'Toronto $174.99'),
    src('Winter tire 205/55R16 Toronto', 'https://www.amazon.ca/x', 'Toronto $169.99'),
  ]);
  assert.deepEqual(out.map((s) => s.url).sort(), ['https://www.amazon.ca/x', 'https://www.costco.ca/x']);
  // "ok … tire" scattered is not OK Tire; adjacent phrase is.
  const okOut = ls.filterRelevantSources('205/55R16 winter tire prices OK Tire Costco Toronto', [
    src('Winter tire 205/55R16 Toronto', 'https://shop.example/x', 'ok so this winter tire 205/55R16 Toronto'),
    src('OK Tire winter tire 205/55R16 Toronto', 'https://shop2.example/x', 'Toronto $159.99'),
  ]);
  assert.deepEqual(okOut.map((s) => s.url), ['https://shop2.example/x']);
});

test('SEARCH: P/LT/ZR tire sizes; size mandatory in strict and relaxed', () => {
  assert.deepEqual(ls.tireSizeTerms('P205/55R16 LT265/70R17 205/55ZR16'),
    ['tiresize2055516', 'tiresize2657017', 'tiresize2055516'].filter((v, i, a) => a.indexOf(v) === i));
  const src = (title, url, snippet = '') => ({ title, url, snippet });
  // Long query: wrong size would pass 75% without the mandatory rule.
  const q = 'best winter tire prices Toronto Canada 205/55R16 sale deals';
  const wrong = src('Best winter tire prices Toronto Canada sale deals 225/65R17', 'https://a.example/x', 'winter tire Toronto');
  const right = src('Winter tire P205/55R16 Toronto', 'https://b.example/x', 'best winter tire prices Toronto Canada sale $189.99');
  assert.deepEqual(ls.filterRelevantSources(q, [wrong, right]).map((s) => s.url), ['https://b.example/x']);
  assert.deepEqual(ls.filterRelaxedSources(q, [wrong]).map((s) => s.url), []);
  assert.equal(ls.filterRelaxedSources('winter tire 205/55ZR16 Toronto', [
    src('Winter tire LT205/55R16', 'https://c.example/x', 'Toronto'),
  ]).length, 1);
  assert.deepEqual(ls.filterRelevantSources('winter tire 205/55ZR16 Toronto', [
    src('Winter tire P205/55R16 Toronto', 'https://c.example/x', '$189.99'),
  ]).map((s) => s.url), ['https://c.example/x']);
});

test('SEARCH: URL/error hardening + incomplete payload on HTTP 200', async () => {
  const payload = { output: [
    { type: 'web_search_call', action: { sources: [
      { url: 'https://user:pass@shop.example/x', title: 'creds' },
      { url: 'http://169.254.169.254/latest/meta-data', title: 'metadata' },
      { url: 'http://192.168.1.1/admin', title: 'lan' },
      { url: 'https://shop.example/has space', title: 'space' },
      { url: 'https://www.costco.ca/tire#frag', title: 'Costco tire' },
    ] } },
  ] };
  assert.deepEqual(oa.parseOpenAiSearchResponse(payload).sources.map((s) => s.url),
    ['https://www.costco.ca/tire']);
  await assert.rejects(
    oa.openAiWebSearch('tires', { env: { OPENAI_API_KEY: 'k' },
      fetchFn: async () => jsonRes({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, output: [] }) }),
    (e) => e.code === 'openai_search_max_output_tokens');
  await assert.rejects(
    oa.openAiVision('hi', [PNG_1PX], { env: { OPENAI_API_KEY: 'k' },
      fetchFn: async () => jsonRes({ error: { code: 'bad code!!\nInjected: yes' } }, 400) }),
    (e) => /^[a-z0-9_-]+$/.test(e.code));
});

test('SEARCH: total budget bounds OpenAI + scraper fallback together', async () => {
  const fetchFn = async (url, init) => {
    if (String(url).includes('api.openai.com')) return jsonRes({ error: { code: 'server_error' } }, 500);
    return { ok: false, status: 403, body: null, text: async () => '' };
  };
  const found = await ls.hostedLiveSearch('winter tire prices Toronto', fetchFn,
    { openAiEnv: { OPENAI_API_KEY: 'test-key' }, budgetMs: 3000, openAiTimeoutMs: 25000 });
  assert.deepEqual(found, []); // degraded honestly inside the budget
  // Budget already spent by a slow OpenAI call -> scrapers skipped.
  let scraperCalls = 0;
  const slow = async (url) => {
    if (String(url).includes('api.openai.com')) {
      await new Promise((r) => setTimeout(r, 60));
      return jsonRes({ error: { code: 'server_error' } }, 500);
    }
    scraperCalls++;
    return { ok: false, status: 403, body: null, text: async () => '' };
  };
  await ls.hostedLiveSearch('winter tire prices Toronto', slow,
    { openAiEnv: { OPENAI_API_KEY: 'test-key' }, budgetMs: 50 });
  assert.equal(scraperCalls, 0);
});
