import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { weatherPlace, weatherSource, deterministicWeatherAnswer } from '../base44/shared/liveSearch.ts';

test('weather place filler phrasings -> Toronto', () => {
  for (const q of ["What's Toronto weather today?", 'Hey Toronto weather', 'Show Toronto weather', 'Give me Toronto weather', 'What is the weather in Toronto today, Saturday December 26, 2026? Cite your sources with links.'])
    assert.equal(weatherPlace(q), 'Toronto', q);
});

test('weather retry + temps + EC fallback', async () => {
  let n = 0;
  const flaky = async () => { if (++n === 1) throw new Error('timeout'); return { ok: true, json: async () => ({ timezone: 'America/Toronto', current: { time: '2026-12-26T17:00', temperature_2m: -2, apparent_temperature: -7, relative_humidity_2m: 80, weather_code: 71, wind_speed_10m: 20 }, daily: { temperature_2m_max: [0], temperature_2m_min: [-6], precipitation_probability_max: [60] } }) }; };
  const s = await weatherSource('Toronto weather today', flaky);
  assert.match(s[0].snippet, /-2°C/); assert.match(s[0].snippet, /high 0°C low -6°C/);
  assert.match(deterministicWeatherAnswer(s), /Sources:/);
  const ec = async (url) => String(url).includes('open-meteo') ? { ok: false, status: 503 } : { ok: true, text: async () => '<html>Condition: Mostly Cloudy Pressure 101 Temperature: 3.7° C</html>' };
  const s2 = await weatherSource('Toronto weather', ec);
  assert.match(s2[0].snippet, /3\.7°C/);
});

test('vision denial retry + best tier wiring', () => {
  const lbc = fs.readFileSync('base44/shared/lbcAi.ts', 'utf8');
  assert.match(lbc, /isVisionDenial/); assert.match(lbc, /dedicated\s*\n?\s*\/\/ vision|short dedicated/);
  assert.match(lbc, /images\.length \? 'best'/);
  assert.match(lbc, /vision_question/);
  const chat = fs.readFileSync('base44/functions/chatWithLumina/entry.ts', 'utf8');
  assert.match(chat, /vision_question: String\(message/);
});

test('builder guard stops page handlers + old-page escapes', () => {
  const p = fs.readFileSync('src/components/build/PreviewPane.jsx', 'utf8');
  assert.match(p, /stopImmediatePropagation/);
  assert.match(p, /data-href/); assert.match(p, /onclick\*="location"/);
  assert.match(p, /<base\\b/); assert.match(p, /refresh/);
  assert.match(p, /target\\s\*=/);
  // guard injected early (head) not only before </body>
  assert.match(p, /<head\\b/);
});

test('video fal fallback + queue/preview wiring', () => {
  const v = fs.readFileSync('base44/shared/videoJobs.ts', 'utf8');
  assert.match(v, /veo3\.1\/lite/); assert.match(v, /kling-video/);
  assert.match(v, /queue_state/); assert.match(v, /preview_draft: true/);
  assert.match(v, /Transient status failure/);
  const s = fs.readFileSync('src/pages/Studio.jsx', 'utf8');
  assert.match(s, /useState\(8\)/); assert.match(s, /Preview draft only/);
});
