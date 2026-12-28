// Regression tests for the top diagnostic defects: end-call, sticky
// live-search toggle, leaked internal notices/instructions, and the
// Ottawa/Kanata Environment Canada weather fallback.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const live = await import('../base44/shared/liveSearch.ts');

test('end-call: header/VoicePanel toggle ends the call, mic-start timer guarded', () => {
  const c = read('src/pages/Converse.jsx');
  assert.ok(c.includes('if (call?.active) { stopSpeaking(); call.endCall(); }'));
  assert.ok(!/toggleVoiceMode[\s\S]{0,300}setExpanded\(true\)/.test(c));
  const p = read('src/components/call/CallProvider.jsx');
  assert.ok(p.includes('if (activeRef.current && gen === genRef.current && !mutedRef.current) micRef.current?.start()'));
  // endCall stops TTS + mic (watchdog interval is keyed on `active`) and clears state
  assert.ok(p.includes('activeRef.current = false; stopSpeaking(); micRef.current?.stop()'));
  assert.ok(p.includes("setTranscript(''); setReply(''); setTyped(''); setSending(false)"));
});

test('search toggle defaults off, does not persist, resets on New Chat', () => {
  const c = read('src/pages/Converse.jsx');
  assert.ok(c.includes('const [liveSearch, setLiveSearch] = useState(false);'));
  assert.ok(!c.includes("localStorage.getItem('lbc-live-search')"));
  assert.ok(!c.includes("localStorage.setItem('lbc-live-search'"));
  assert.ok(/handleNew = \(\) => \{[\s\S]*?setLiveSearch\(false\);/.test(c));
});

test('toggle permits but does not force search for non-search prompts', () => {
  assert.equal(live.shouldLiveSearch('hello there', true), false);
  assert.equal(live.shouldLiveSearch('write me a poem about autumn', true), false);
  assert.equal(live.shouldLiveSearch('what are tire prices in Toronto', true), true);
  assert.equal(live.shouldLiveSearch('weather in Ottawa tomorrow', true), true);
  assert.equal(live.shouldLiveSearch('weather in Ottawa tomorrow', false), true);
  assert.equal(live.needsLiveSearch('hello'), false);
});

test('leaked internal instructions/provider narration are stripped, answer kept', () => {
  const dirty = [
    'Ottawa will be cold tomorrow.',
    'Use only the live evidence above and cite it.',
    'Answer using these results for current facts and cite sources inline as markdown links.',
    'DuckDuckGo returned 202 with no results.',
    'Live search failed this time (grounding unavailable).',
    '',
    'Sources:',
    '1. [Environment Canada](<https://weather.gc.ca/en/location/index.html?coords=45.422,-75.697>)',
  ].join('\n');
  const clean = live.stripInternalLeaks(dirty);
  assert.ok(clean.includes('Ottawa will be cold tomorrow.'));
  assert.ok(clean.includes('Sources:'));
  assert.ok(clean.includes('weather.gc.ca'));
  assert.ok(!/live evidence|DuckDuckGo|grounding unavailable|cite sources inline/i.test(clean));
});

test('echoed live-search status/date instruction lines are stripped, legit text kept', () => {
  const dirty = [
    'LIVE WEB SEARCH IS ON FOR THIS ANSWER: you must ground current facts in live web results and cite named markdown links for sources actually used.',
    'LIVE WEB SEARCH IS OFF FOR THIS ANSWER: do not claim you searched, and cite only sources present above.',
    'Note: live search returned no relevant citable sources. Say so plainly and do not invent current facts or citations.',
    'Current date/time: Sunday, December 27, 2026 at 7:55 p.m. America/Toronto. "Today" means this date only — ignore any later promo/cutoff date mentioned elsewhere.',
    'Ottawa will be cold tomorrow.',
    'Current date/time in Ottawa is Sunday evening.',
    'Live web search is available in settings.',
    '',
    'Sources:',
    '1. [Environment Canada](<https://weather.gc.ca/en/location/index.html?coords=45.422,-75.697>)',
  ].join('\n');
  const clean = live.stripInternalLeaks(dirty);
  assert.ok(!/live web search is (on|off) for this answer/i.test(clean), clean);
  assert.ok(!/no relevant citable sources/i.test(clean), clean);
  assert.ok(!/ignore any later/i.test(clean), clean);
  assert.ok(clean.includes('Ottawa will be cold tomorrow.'));
  assert.ok(clean.includes('Current date/time in Ottawa is Sunday evening.'));
  assert.ok(clean.includes('Live web search is available in settings.'));
  assert.ok(clean.includes('Sources:'));
  assert.ok(clean.includes('weather.gc.ca'));
});

test('degraded notice only when user asked current/search info; output stripped before persist', () => {
  const e = read('base44/functions/chatWithLumina/entry.ts');
  assert.ok(e.includes('liveSearchStatus.degraded && needsLiveSearch(msgStr)'));
  assert.ok(e.includes('assistantContent = stripInternalLeaks(assistantContent);'));
  assert.ok(!e.includes('grounding unavailable'));
});

const EC_HTML = `<html><body>Condition: Cloudy Pressure: 101.2 Temperature: -2.0 °C
Detailed Forecast
Today, 28 Dec Cloudy. High minus 1. Night: Low minus 8.
Tomorrow, 29 Dec Sunny. High plus 2. Night: Low minus 5.
Tue, 30 Dec Light snow. High zero. Night: Low minus 6.
Normals: high -4</body></html>`;

function ecFetch(calls) {
  return async (url) => {
    calls.push(String(url));
    if (String(url).includes('weather.gc.ca')) {
      return { ok: true, status: 200, text: async () => EC_HTML, json: async () => ({}) };
    }
    throw new Error('open-meteo down');
  };
}

test('Ottawa tomorrow: EC fallback gives dated forecast rows + citation', async () => {
  const calls = [];
  const sources = await live.weatherSource('weather in Ottawa tomorrow', ecFetch(calls), 'America/Toronto');
  assert.equal(sources.length, 1);
  assert.ok(calls.some((u) => u.includes('weather.gc.ca') && u.includes('coords=45.422,-75.697')), calls.join(','));
  assert.ok(sources[0].snippet.includes('Ottawa weather now: -2.0°C'));
  assert.ok(/^- Tomorrow, 29 Dec: sunny, high 2°C, low -5°C/m.test(sources[0].snippet), sources[0].snippet);
  assert.ok(!sources[0].snippet.includes('could not be fetched'));
  const answer = live.deterministicWeatherAnswer(sources, Date.UTC(2026, 11, 28, 12), 'America/Toronto');
  assert.ok(answer.includes('Sources:'));
  assert.ok(answer.includes('weather.gc.ca'));
});

test('Kanata tomorrow: EC fallback with Kanata coordinates', async () => {
  const calls = [];
  const sources = await live.weatherSource('Kanata weather tomorrow', ecFetch(calls), 'America/Toronto');
  assert.equal(sources.length, 1);
  assert.ok(calls.some((u) => u.includes('coords=45.309,-75.899')), calls.join(','));
  assert.ok(sources[0].title.includes('Kanata'));
  assert.ok(/Tomorrow, 29 Dec/.test(sources[0].snippet));
  assert.equal(live.environmentCanadaUrl(45.4215, -75.6972),
    'https://weather.gc.ca/en/location/index.html?coords=45.422,-75.697');
});
