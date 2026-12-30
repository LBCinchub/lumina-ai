// Move 1 — live-search reliability acceptance set.
// Regression for Dec 27, 2026, live: the stored OPENAI_API_KEY was
// invalid (fixed by a key swap), then the search failed with
// openai_search_timeout at 25s, and the keyless DuckDuckGo/Bing
// fallback is captcha/403-blocked from Base44 egress. The same
// tire-price query repeated several times must come back cited or as
// a clean retry — never a silent timeout, never an invented price.
// All provider calls are mocked — no live key, no network.
import test from 'node:test';
import assert from 'node:assert/strict';

const ls = await import('../base44/shared/liveSearch.ts');
const lbc = await import('../base44/shared/lbcAi.ts');

// The Dec 27 live query and its one good answer: Canadian Tire,
// MotoMaster AWII All Season Tire, 205/55R16, $96 CAD.
const QUERY = 'Find 205/55R16 tires with prices from Canadian Tire';
const CT_URL = 'https://www.canadiantire.ca/en/pdp/motomaster-awii-all-season-tire-205-55r16.html';
const CT_TEXT = 'Canadian Tire lists the MotoMaster AWII All Season Tire, size 205/55R16, for $96 CAD.';
function ctPayload() {
  return {
    output: [
      { type: 'web_search_call', action: { type: 'search', sources: [
        { url: CT_URL, title: 'MotoMaster AWII All Season Tire | Canadian Tire' },
      ] } },
      { type: 'message', role: 'assistant', content: [{
        type: 'output_text', text: CT_TEXT,
        annotations: [
          { type: 'url_citation', url: CT_URL, title: 'MotoMaster AWII All Season Tire | Canadian Tire', start_index: 0, end_index: CT_TEXT.length },
        ],
      }] },
    ],
  };
}
// Same shape, wrong size: must fail the relevance filter, never pass.
function wrongSizePayload() {
  const text = 'Canadian Tire lists the MotoMaster AWII All Season Tire, size 225/65R17, for $219.99 CAD.';
  return {
    output: [
      { type: 'web_search_call', action: { type: 'search', sources: [
        { url: 'https://www.canadiantire.ca/en/pdp/motomaster-awii-all-season-tire-225-65r17.html', title: 'MotoMaster AWII All Season Tire | Canadian Tire' },
      ] } },
      { type: 'message', role: 'assistant', content: [{
        type: 'output_text', text,
        annotations: [
          { type: 'url_citation', url: 'https://www.canadiantire.ca/en/pdp/motomaster-awii-all-season-tire-225-65r17.html', title: 'MotoMaster AWII All Season Tire | Canadian Tire', start_index: 0, end_index: text.length },
        ],
      }] },
    ],
  };
}
const jsonRes = (payload, status = 200) => ({ ok: status < 300, status, json: async () => payload, text: async () => JSON.stringify(payload), body: null });
const blockedRes = (status = 403) => ({ ok: false, status, body: null, text: async () => '' });
const timeoutErr = () => { const e = new Error('timed out'); e.name = 'TimeoutError'; return e; };
// Retry delay shortened for speed (default 500ms); the retry itself is
// what is under test, not the wait.
const FAST = { openAiEnv: { OPENAI_API_KEY: 'test-key' }, openAiRetryDelayMs: 5 };

test('MOVE1-1: same tire-price query x3 — cited $96 CAD Canadian Tire price, provider openai_search, every run', async () => {
  let openAiCalls = 0;
  const providers = [];
  const fetchFn = async (url) => {
    if (String(url).includes('api.openai.com')) { openAiCalls++; return jsonRes(ctPayload()); }
    throw new Error('scraper must not run when OpenAI search succeeds: ' + url);
  };
  for (let run = 0; run < 3; run++) {
    const found = await ls.hostedLiveSearch(QUERY, fetchFn, { ...FAST, onProvider: (p) => providers.push(p) });
    assert.equal(found.length, 1, `run ${run + 1}`);
    assert.ok(found[0].url.includes('canadiantire.ca'), `run ${run + 1}`);
    assert.match(found[0].snippet, /\$96 CAD/, `run ${run + 1}`);
  }
  assert.equal(openAiCalls, 3, 'one OpenAI call per run, no retry on success');
  assert.deepEqual(providers, ['openai_search', 'openai_search', 'openai_search']);
});

test('MOVE1-2: OpenAI timeout once, then success — sources returned, exactly 2 OpenAI calls', async () => {
  let openAiCalls = 0;
  let outcome;
  const fetchFn = async (url) => {
    if (String(url).includes('api.openai.com')) {
      openAiCalls++;
      if (openAiCalls === 1) throw timeoutErr();
      return jsonRes(ctPayload());
    }
    throw new Error('scraper must not run: ' + url);
  };
  const found = await ls.hostedLiveSearch(QUERY, fetchFn, { ...FAST, onSearchOutcome: (o) => { outcome = o; } });
  assert.equal(openAiCalls, 2, 'one retry after the timeout, then success');
  assert.equal(found.length, 1);
  assert.match(found[0].snippet, /\$96 CAD/);
  assert.equal(outcome.ok, true);
  assert.equal(outcome.provider, 'openai_search');
  assert.equal(outcome.openAi.attempts, 2);
});

test('MOVE1-3: OpenAI timeout twice + scrapers 403 — no sources, failureCode openai_search_timeout, outcome reported once', async () => {
  let openAiCalls = 0;
  const outcomes = [];
  const fetchFn = async (url) => {
    if (String(url).includes('api.openai.com')) { openAiCalls++; throw timeoutErr(); }
    return blockedRes(403);
  };
  const found = await ls.hostedLiveSearch(QUERY, fetchFn, { ...FAST, onSearchOutcome: (o) => outcomes.push(o) });
  assert.deepEqual(found, []);
  assert.equal(openAiCalls, 2, 'exactly one retry, then give up — no endless loop');
  assert.equal(outcomes.length, 1, 'the failure is reported exactly once, not swallowed and not repeated');
  assert.equal(outcomes[0].ok, false);
  assert.equal(outcomes[0].failureCode, 'openai_search_timeout');
  assert.equal(outcomes[0].openAi.attempts, 2);
  assert.equal(outcomes[0].scrapers.attempted, 4);
  assert.equal(outcomes[0].scrapers.blocked, 4);
});

test('MOVE1-4: invalid_api_key (401) — exactly 1 OpenAI call, no retry, failureCode openai_search_invalid_api_key', async () => {
  let openAiCalls = 0;
  const outcomes = [];
  const fetchFn = async (url) => {
    if (String(url).includes('api.openai.com')) { openAiCalls++; return jsonRes({ error: { code: 'invalid_api_key' } }, 401); }
    return blockedRes(403);
  };
  const found = await ls.hostedLiveSearch(QUERY, fetchFn, { ...FAST, onSearchOutcome: (o) => outcomes.push(o) });
  assert.deepEqual(found, []);
  assert.equal(openAiCalls, 1, 'auth failures are never retried — a retry cannot fix a bad key');
  assert.equal(outcomes.length, 1);
  assert.equal(outcomes[0].failureCode, 'openai_search_invalid_api_key');
});

test('MOVE1-5: blocked fallback is its own failure state — filter-dropped OpenAI + blocked scrapers is search_providers_blocked; OpenAI 500 retries once then reports openai_search_server_error', async () => {
  // 5a: OpenAI answers, but with the wrong size — the relevance filter
  // drops it, so it is not a retryable provider failure. The scrapers
  // are all 403 (one is the DuckDuckGo captcha page itself).
  let outcomes = [];
  const fetchFnA = async (url) => {
    if (String(url).includes('api.openai.com')) return jsonRes(wrongSizePayload());
    if (String(url).includes('html.duckduckgo.com')) return { ok: true, status: 200, body: null, text: async () => '<html><body>Unfortunately, bots use DuckDuckGo too. Please verify.</body></html>' };
    return blockedRes(403);
  };
  const foundA = await ls.hostedLiveSearch(QUERY, fetchFnA, { ...FAST, onSearchOutcome: (o) => outcomes.push(o) });
  assert.deepEqual(foundA, [], 'a wrong-size result must never pass as the answer');
  assert.equal(outcomes.length, 1);
  assert.equal(outcomes[0].failureCode, 'search_providers_blocked');
  assert.equal(outcomes[0].scrapers.blocked, 4, '403s and the captcha page both count as blocked');
  // 5b: OpenAI 500 is retryable, so it is attempted twice; with the
  // scrapers blocked too, the specific OpenAI code is what surfaces.
  let openAiCalls = 0;
  outcomes = [];
  const fetchFnB = async (url) => {
    if (String(url).includes('api.openai.com')) { openAiCalls++; return jsonRes({ error: { code: 'server_error' } }, 500); }
    return blockedRes(403);
  };
  const foundB = await ls.hostedLiveSearch(QUERY, fetchFnB, { ...FAST, onSearchOutcome: (o) => outcomes.push(o) });
  assert.deepEqual(foundB, []);
  assert.equal(openAiCalls, 2, 'one retry on a retryable 500');
  assert.equal(outcomes[0].failureCode, 'openai_search_server_error');
});

test('MOVE1-6: always-on flag + intent gate + lbcAi surfaces the specific error_code (no invented price)', async () => {
  // Flag: live search is ON unless explicitly turned off.
  assert.equal(ls.parseLiveSearchFlag(undefined), true);
  assert.equal(ls.parseLiveSearchFlag(null), true);
  assert.equal(ls.parseLiveSearchFlag(true), true);
  assert.equal(ls.parseLiveSearchFlag('true'), true);
  assert.equal(ls.parseLiveSearchFlag(1), true);
  assert.equal(ls.parseLiveSearchFlag(false), false);
  assert.equal(ls.parseLiveSearchFlag('false'), false);
  assert.equal(ls.parseLiveSearchFlag(0), false);
  assert.equal(ls.parseLiveSearchFlag('0'), false);
  // Intent gate still applies: greetings and build/create requests
  // never search, and a bare price ask still respects an off toggle.
  assert.equal(ls.shouldLiveSearch('hello', true), false);
  assert.equal(ls.shouldLiveSearch('Build me a website', true), false);
  assert.equal(ls.shouldLiveSearch(QUERY, true), true);
  assert.equal(ls.shouldLiveSearch(QUERY, false), false);

  // End to end through invokeLbcAi: OpenAI times out twice, scrapers
  // 403, the LBC API answers honestly — the specific code must reach
  // onLiveSearchStatus, and the reply must carry no invented price.
  const realFetch = globalThis.fetch;
  const realDeno = globalThis.Deno;
  globalThis.Deno = { env: { get: (n) => (n === 'OPENAI_API_KEY' ? 'test-key' : n === 'LBC_API_KEY' ? 'test-lbc-key' : '') } };
  let liveStatus;
  globalThis.fetch = async (url) => {
    if (String(url).includes('api.openai.com')) throw timeoutErr();
    if (String(url).includes('lbc-ai-api.vercel.app')) return jsonRes({ text: "I couldn't verify a Canadian Tire listing or price for 205/55R16 tires in the search results." });
    return blockedRes(403);
  };
  try {
    const out = await lbc.invokeLbcAi({}, {
      prompt: QUERY,
      add_context_from_internet: true,
      timezone: 'America/Toronto',
      onLiveSearchStatus: (s) => { liveStatus = s; },
    });
    assert.deepEqual(liveStatus, { requested: true, used: false, degraded: true, error_code: 'openai_search_timeout' });
    assert.doesNotMatch(out, /\$\d/, 'no invented price in the reply');
    assert.doesNotMatch(out, /canadiantire\.ca/, 'no invented citation in the reply');
  } finally {
    globalThis.fetch = realFetch;
    globalThis.Deno = realDeno;
  }
});
