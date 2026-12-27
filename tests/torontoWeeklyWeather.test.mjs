import test from 'node:test';
import assert from 'node:assert/strict';
import { isWeatherQuery, weatherPlace, weatherForecastDays, isPureWeatherQuery, shouldLiveSearch, weatherSource, deterministicWeatherAnswer, filterRelevantSources } from '../base44/shared/liveSearch.ts';

// Exact user-reported prompt (photo): previously isWeatherQuery excluded
// "next week", so it fell to generic search, relevance filtering required
// the literal words "next week" in a source, and the answer degraded to
// "live search grounding unavailable" with no citations.
const EXACT = 'check online whats the weather in toronto today and for next week';

const weeklyPayload = {
  timezone: 'America/Toronto',
  current: { time: '2026-12-27T13:00', temperature_2m: -2, apparent_temperature: -7, relative_humidity_2m: 70, wind_speed_10m: 15, weather_code: 73 },
  daily: {
    time: ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'],
    weather_code: [73, 71, 3, 61, 0, 2, 85, 63],
    temperature_2m_max: [0, -1, 2, 4, 1, 0, -3, 3],
    temperature_2m_min: [-6, -7, -4, 0, -5, -6, -9, -1],
    precipitation_probability_max: [80, 60, 20, 90, 10, 30, 70, 85],
  },
};

test('exact reported prompt is a pure Toronto weekly weather query', () => {
  assert.equal(isWeatherQuery(EXACT), true);
  assert.equal(weatherPlace(EXACT, 'America/Toronto').toLowerCase(), 'toronto');
  assert.equal(weatherForecastDays(EXACT), 8); // today + next 7 days
  assert.equal(isPureWeatherQuery(EXACT, 'America/Toronto'), true);
  // Even without the frontend live-search toggle it must auto-search.
  assert.equal(shouldLiveSearch(EXACT, false), true);
});

test('tomorrow / weekend / 7-day variants route to weather, products do not', () => {
  assert.equal(isWeatherQuery('weather in Toronto tomorrow'), true);
  assert.equal(weatherForecastDays('weather in Toronto tomorrow'), 2);
  assert.equal(isWeatherQuery('Toronto weather this weekend'), true);
  assert.equal(weatherForecastDays('Toronto weather this weekend'), 8);
  assert.equal(weatherForecastDays('7-day forecast for Toronto'), 8);
  assert.equal(weatherPlace('weather next week in Toronto'), 'Toronto');
  assert.equal(weatherPlace('Toronto weather next week'), 'Toronto');
  assert.equal(isWeatherQuery('all-weather tires price next week'), false);
  assert.equal(isWeatherQuery('snow tires price in Toronto'), false);
  assert.equal(isWeatherQuery('weatherproof jacket for next week'), false);
  // Extra topics are not pure weather: model answers with source context.
  assert.equal(isPureWeatherQuery('weather in Toronto next week and tire prices', 'America/Toronto'), false);
  assert.equal(isPureWeatherQuery('weather in Toronto next week, should I wear a coat', 'America/Toronto'), false);
});

test('weekly Open-Meteo source: 8 dated rows, conditions, highs/lows, precip, citation', async () => {
  let url = '';
  const fetchFn = async (u) => { url = String(u); return { ok: true, json: async () => weeklyPayload }; };
  const sources = await weatherSource(EXACT, fetchFn, 'America/Toronto');
  assert.equal(sources.length, 1);
  assert.match(url, /api\.open-meteo\.com\/v1\/forecast/);
  assert.match(url, /forecast_days=8/);
  assert.match(url, /daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max/);
  const ans = deterministicWeatherAnswer(sources, Date.parse('2026-12-27T18:00:00Z'), 'America/Toronto');
  assert.match(ans, /-2°C \(snow\)/);
  assert.match(ans, /Toronto forecast \(today and the next 7 days\):/);
  assert.equal((ans.match(/^- /gm) || []).length, 8);
  assert.match(ans, /- Sun, Dec 27 \(today\): snow, high 0°C, low -6°C, precipitation probability 80%/);
  assert.match(ans, /- Thu, Dec 31: clear sky, high 1°C, low -5°C, precipitation probability 10%/);
  assert.match(ans, /- Sun, Jan 3: rain, high 3°C, low -1°C, precipitation probability 85%/);
  assert.match(ans, /Sources:\n1\. \[Toronto weather forecast — Open-Meteo\]\(<https:\/\/api\.open-meteo\.com\//);
  // The same source also passes relevance filtering for the exact query.
  assert.equal(filterRelevantSources(EXACT, sources).length, 1);
});

test('today-only query unchanged: single day, no weekly rows', async () => {
  let url = '';
  const fetchFn = async (u) => { url = String(u); return { ok: true, json: async () => ({ timezone: 'America/Toronto', current: weeklyPayload.current, daily: { temperature_2m_max: [0], temperature_2m_min: [-6], precipitation_probability_max: [20] } }) }; };
  const sources = await weatherSource('Toronto weather today', fetchFn, 'America/Toronto');
  assert.match(url, /forecast_days=1/);
  assert.match(sources[0].snippet, /Today high 0°C low -6°C/);
  assert.doesNotMatch(sources[0].snippet, /next 7 days/);
});

test('Environment Canada fallback parses detailed weekly forecast when Open-Meteo fetch fails (production)', async () => {
  const ecHtml = `<html><body>Condition: Mostly Cloudy Pressure 101 Temperature: 3.7° C
  Detailed Forecast Forecast issued: 3:30 PM EST Sunday 27 December 2026
  Tonight Cloudy. Low plus 1.
  Mon, 28 Dec Cloudy with 30 percent chance of flurries. High plus 5. UV index 1 or low.
  Night Cloudy periods. Low minus 1.
  Tue, 29 Dec A mix of sun and cloud. High plus 3.
  Night Clear. Low zero.
  Wed, 30 Dec Sunny. High 2.
  Night Periods of snow. Low minus 4.
  Thu, 31 Dec Cloudy. High plus 4.
  Night Clear. Low minus 2.
  Fri, 1 Jan Sunny. High 1.
  Night Clear. Low minus 5.
  Sat, 2 Jan Snow. High minus 3.
  Normals Max 0 °C. Min -6 °C.</body></html>`;
  const ec = async (url) => String(url).includes('open-meteo')
    ? { ok: false, status: 429 }
    : { ok: true, text: async () => ecHtml };
  const sources = await weatherSource(EXACT, ec, 'America/Toronto');
  assert.equal(sources.length, 1);
  assert.match(sources[0].snippet, /3\.7°C/);
  assert.match(sources[0].snippet, /Mon, 28 Dec: cloudy with 30 percent chance of flurries, high 5°C, low -1°C/);
  assert.match(sources[0].snippet, /Tue, 29 Dec: a mix of sun and cloud, high 3°C, low 0°C/);
  assert.match(sources[0].snippet, /Wed, 30 Dec: sunny, high 2°C, low -4°C/);
  assert.doesNotMatch(sources[0].snippet, /multi-day forecast could not be fetched/);
  assert.match(deterministicWeatherAnswer(sources), /weather\.gc\.ca/);
});

test('Environment Canada fallback admits weekly forecast is missing', async () => {
  const ec = async (url) => String(url).includes('open-meteo')
    ? { ok: false, status: 503 }
    : { ok: true, text: async () => '<html>Condition: Mostly Cloudy Pressure 101 Temperature: 3.7° C</html>' };
  const sources = await weatherSource(EXACT, ec, 'America/Toronto');
  assert.equal(sources.length, 1);
  assert.match(sources[0].snippet, /3\.7°C/);
  assert.match(sources[0].snippet, /multi-day forecast could not be fetched/);
  assert.match(deterministicWeatherAnswer(sources), /weather\.gc\.ca/);
});

test('invokeLbcAi exact prompt: deterministic weekly answer, no model call, cited', async () => {
  const { invokeLbcAi } = await import('../base44/shared/lbcAi.ts');
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes('open-meteo')) return { ok: true, json: async () => weeklyPayload };
    throw new Error('model/provider must not be called for pure weather: ' + url);
  };
  try {
    let status;
    const out = await invokeLbcAi({}, {
      prompt: EXACT, add_context_from_internet: true, live_search_query: EXACT,
      timezone: 'America/Toronto', onLiveSearchStatus: (s) => { status = s; },
    });
    assert.match(out, /today and the next 7 days/);
    assert.match(out, /Sun, Jan 3/);
    assert.match(out, /Sources:/);
    assert.doesNotMatch(out, /grounding unavailable/);
    assert.equal(status.used, true);
    assert.equal(status.degraded, false);
    assert.equal(status.provider, 'open-meteo');
    assert.ok(calls.every((u) => u.includes('open-meteo')), calls.join(','));
  } finally { globalThis.fetch = realFetch; }
});
