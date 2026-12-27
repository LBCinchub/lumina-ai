// Behavioral regressions for the reviewer send-back: vision-denial
// false positives/negatives, citation validation forms, cleanSearchQuery
// topical destruction, weather place variants, greeting gate, voice /
// failed-send attachment handling, photo follow-ups, research disclosure.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const ls = await import('../base44/shared/liveSearch.ts');
const lbc = await import('../base44/shared/lbcAi.ts');
const cit = await import('../base44/shared/citations.ts');
const composerLib = await import('../src/lib/chatComposer.js');

test('P1 VISION: observations are not denials', () => {
  for (const t of [
    'In the photo, the licence plate is not visible.',
    'The licence plate is not visible in the photo.',
    'Please share the photo with your team.',
    'Please share the photo on Facebook with this caption.',
    'Please share a photo of the finished job when done.',
    'Please upload the photo to your listing.',
    'Please send the photo to your insurer.',
    'The photo shows missing shingles on the roof.',
    'The photo shows a missing tooth.',
    "I can't see any damage in the photo.",
    'No photo ID is visible in the image.',
  ]) assert.equal(lbc.isVisionDenial(t), false, t);
});

test('P1 VISION: curly-apostrophe denials are caught', () => {
  for (const t of [
    'I don’t see any photo attached.',
    'I can’t view the image.',
    'The image isn’t visible to me.',
    'I haven’t received a photo.',
    'The photo wasn’t provided.',
    'As a text-based model, I can’t view that.',
    'Please share the photo with me so I can see it.',
    'Please send a photo of the damage.',
    'I cannot view the attached photo.',
  ]) assert.equal(lbc.isVisionDenial(t), true, t);
});

test('P1 CITATIONS: bare/autolink/reference/title links validated', () => {
  const sources = [{ title: 'Real', url: 'https://real.example/a' }];
  const cases = [
    ['See https://fake.example/b and https://real.example/a.',
     'See and https://real.example/a.'],
    ['See <https://fake.example/b> and <https://real.example/a>.',
     'See and <https://real.example/a>.'],
    ['See [Fake](https://fake.example/b "Title") and [Real](https://real.example/a "Title").',
     'See Fake and [Real](https://real.example/a "Title").'],
    ["See [Fake](<https://fake.example/b> 'Title').", 'See Fake.'],
    ['See [Fake](https://fake.example/b (Title)).', 'See Fake.'],
    ['See ![Fake](https://fake.example/b.png).', 'See Fake.'],
  ];
  for (const [input, expected] of cases) {
    assert.equal(cit.validateCitations(input, sources), expected, input);
  }
  // Reference links + definitions: invented definition and link demoted,
  // real reference kept whole.
  const ref = cit.validateCitations(
    'See [Fake][1] and [Real][2].\n\n[1]: https://fake.example/b\n[2]: https://real.example/a "Real"',
    sources);
  assert.match(ref, /See Fake and \[Real\]\[2\]\./);
  assert.doesNotMatch(ref, /fake\.example/);
  assert.match(ref, /\[2\]: https:\/\/real\.example\/a/);
  // Shortcut reference with invented definition.
  const shortcut = cit.validateCitations('See [Fake].\n\n[Fake]: https://fake.example/b', sources);
  assert.doesNotMatch(shortcut, /fake\.example/);
  assert.match(shortcut, /See Fake\./);
  // Code is never touched.
  assert.match(cit.validateCitations('`https://fake.example/b`', sources), /fake\.example/);
});

test('P1 CITATIONS: zero sources strips every invented link', () => {
  const out = cit.validateCitations(
    'See [Fake](https://fake.example/b), https://fake.example/c and <https://fake.example/d>.', []);
  assert.doesNotMatch(out, /fake\.example/);
  assert.match(out, /See Fake,/);
  // Null/undefined means validation does not apply.
  assert.match(cit.validateCitations('See [X](https://x.example/)', null), /x\.example/);
  assert.match(cit.validateCitations('See [X](https://x.example/)', undefined), /x\.example/);
});

test('P1 CITATIONS: deepSearch invented sources are not legitimized', () => {
  const fetched = [{ title: 'Real', url: 'https://real.example/a' }];
  const merged = cit.onlyKnownSources(
    [...fetched, { title: 'Invented', url: 'https://fake.example/b' }, { title: 'Real again', url: 'https://real.example/a/' }],
    fetched);
  assert.deepEqual(merged, [{ title: 'Real', url: 'https://real.example/a' }]);
  assert.deepEqual(cit.onlyKnownSources([{ title: 'Invented', url: 'https://fake.example/b' }], []), []);
  const deep = read('base44/functions/deepSearch/entry.ts');
  assert.match(deep, /onlyKnownSources\(/);
  assert.match(deep, /validateCitations\(v, sources\)/);
  assert.match(deep, /No citable sources were found/);
  const ai = read('base44/shared/lbcAi.ts');
  assert.match(ai, /searchAttempted/);
  assert.match(ai, /cleaned\.sources = citeSources\.map/);
  assert.match(ai, /validateCitations\(text, citeSources\)/);
});

test('P1 SEARCH: cleanSearchQuery keeps topical queries intact', () => {
  const keep = [
    'Google stock price today',
    'Google search engine market share',
    'search engine optimization prices',
    'how to return JSON in Express',
    'Return JSON from an Express route',
    'dealing with sources of stress',
    'sources of stress in nurses',
    'how to cite sources in APA',
    'events on December 26, 2026 in Toronto',
    'Toronto events December 26 2026',
    'what happened on December 26, 2026',
    'check engine light meaning',
    'answer only one question at a time',
    'never say never lyrics',
  ];
  for (const q of keep) assert.equal(ls.cleanSearchQuery(q), q, q);
  // Google/search stay required terms when topical, so an Apple-stock or
  // generic page cannot pass for a Google-stock query.
  assert.ok(ls.queryTerms('Google stock price').includes('google'));
  assert.deepEqual(
    ls.filterRelevantSources('Google stock price', [
      { title: 'Apple stock price', url: 'https://a.example/1', snippet: 'stock price' },
      { title: 'Google stock price', url: 'https://b.example/2', snippet: 'stock price' },
    ]).map(s => s.url),
    ['https://b.example/2']);
  // Instruction tails still strip.
  assert.equal(ls.cleanSearchQuery('tire prices Toronto. Cite sources with links.'), 'tire prices Toronto');
  assert.equal(ls.cleanSearchQuery('EV battery prices. Return JSON with fields: answer, sources.'), 'EV battery prices');
  assert.equal(ls.cleanSearchQuery('google tire prices Toronto'), 'tire prices Toronto');
  assert.equal(ls.cleanSearchQuery('please search for tire prices in Toronto and cite sources'), 'tire prices in Toronto');
  assert.equal(
    ls.cleanSearchQuery('What is the weather in Toronto today, Saturday December 26, 2026? Cite your sources with links.'),
    'the weather in Toronto today');
});

test('P2 WEATHER: Sacramento explicit variants resolve to Sacramento', () => {
  for (const q of [
    'weather in Sacramento, California',
    'Sacramento weather today',
    'weather for Sacramento CA',
    'what is the weather like in Sacramento?',
    'Sacramento, California weather forecast',
    'temperature in Sacramento, CA',
    'weather Sacramento',
    'forecast Sacramento California',
    "Sacramento's weather",
    'Sacramento CA weather',
    'weather at Sacramento',
    'how hot is it in Sacramento today',
    'is it sunny in Sacramento',
  ]) {
    assert.equal(ls.weatherPlace(q), 'Sacramento', q);
    assert.equal(ls.isWeatherQuery(q), true, q);
    assert.equal(ls.shouldLiveSearch(q, false), true, q);
  }
  assert.equal(ls.weatherPlace('weather in New York'), 'New York');
  assert.equal(ls.weatherPlace('weather for New York NY'), 'New York');
  assert.equal(ls.weatherPlace('Buffalo New York weather'), 'Buffalo');
  assert.equal(ls.weatherPlace('weather today', 'UTC'), '');
});

test('P2 WEATHER: place phrase matching is punctuation/state tolerant', () => {
  const src = (title, url, snippet = '') => ({ title, url, snippet });
  assert.deepEqual(
    ls.filterRelevantSources('weather in Sacramento, California', [
      src('Sacramento weather forecast', 'https://a.example/1'),
      src('Sacramento, CA weather', 'https://b.example/2'),
      src('California weather', 'https://c.example/3'),
    ]).map(s => s.url),
    ['https://a.example/1', 'https://b.example/2']);
  assert.deepEqual(
    ls.filterRelevantSources('weather in St. Louis', [
      src('St Louis weather forecast', 'https://a.example/1'),
      src('Louisville weather', 'https://c.example/3'),
    ]).map(s => s.url),
    ['https://a.example/1']);
  assert.deepEqual(
    ls.filterRelevantSources('weather in Winston-Salem', [
      src('Winston Salem weather', 'https://a.example/1'),
    ]).map(s => s.url),
    ['https://a.example/1']);
  // Multi-word place still cannot pass on one shared word.
  assert.deepEqual(
    ls.filterRelevantSources('weather in New York', [
      src('New weather gear', 'https://a.example/1', 'yorkshire weather'),
    ]), []);
});

test('P2 SEARCH: greeting prefix does not block a real question', () => {
  for (const m of ['hi weather in Toronto', 'hello, Toronto weather?', 'thanks, weather in Toronto?', 'good morning, Sacramento weather']) {
    assert.equal(ls.shouldLiveSearch(m, false), true, m);
    assert.equal(ls.isGreetingOnly(m), false, m);
  }
  assert.equal(ls.shouldLiveSearch('ok google stock price', true), true);
  assert.equal(ls.shouldLiveSearch('hey, search tire prices Toronto', true), true);
  for (const m of ['hi', 'hi there', 'hello!', 'thanks so much', 'okay', 'good morning']) {
    assert.equal(ls.isGreetingOnly(m), true, m);
    assert.equal(ls.shouldLiveSearch(m, true), false, m);
  }
});

test('P2 VOICE: auto-submit holds while uploading/disabled', () => {
  assert.deepEqual(composerLib.voiceSubmitDecision({ disabled: false, uploading: true }),
    { action: 'hold', reason: 'uploading' });
  assert.deepEqual(composerLib.voiceSubmitDecision({ disabled: true, uploading: false }),
    { action: 'hold', reason: 'disabled' });
  assert.deepEqual(composerLib.voiceSubmitDecision({ disabled: false, uploading: false }),
    { action: 'submit', reason: null });
  const composer = read('src/components/chat/Composer.jsx');
  assert.match(composer, /voiceSubmitDecision\(\{ disabled: disabledRef\.current, uploading: uploadingRef\.current \}\)/);
  assert.match(composer, /Voice message held/);
});

test('P2 SEND: failed send restores attachments, merged and deduped', () => {
  const photo = { name: 'a.jpg', dataUrl: 'data:image/jpeg;base64,AAA', inline: true };
  const other = { name: 'b.jpg', dataUrl: 'data:image/jpeg;base64,BBB', inline: true };
  assert.deepEqual(composerLib.mergeRestoredAttachments([], [photo]), [photo]);
  assert.deepEqual(composerLib.mergeRestoredAttachments([other], [photo]), [photo, other]);
  assert.deepEqual(composerLib.mergeRestoredAttachments([photo], [photo]), [photo]);
  const composer = read('src/components/chat/Composer.jsx');
  assert.match(composer, /ok === false\) restoreAttachments\(pending\)/);
  assert.match(composer, /mergeRestoredAttachments\(attachmentsRef\.current, restored\)/);
  const converse = read('src/pages/Converse.jsx');
  assert.match(converse, /if \(isSendingRef\.current\) return false;/);
  assert.match(converse, /return false;\n    \} finally/);
});

test('P2 FOLLOW-UP: refersToPhoto true/false cases', () => {
  for (const t of [
    'what color is it?',
    'what does it say?',
    'read the text',
    'who is in the photo?',
    "what's in this picture?",
    'describe what is in it',
    'is that a crack?',
    'how many are there in it?',
    'zoom in on it',
  ]) assert.equal(composerLib.refersToPhoto(t), true, t);
  for (const t of [
    'generate a photo of a cat',
    'send me a picture of a beach',
    'what is in it for me?',
    'what is the weather in Toronto?',
    'write a poem about autumn',
  ]) assert.equal(composerLib.refersToPhoto(t), false, t);
  const converse = read('src/pages/Converse.jsx');
  assert.match(converse, /refersToPhoto\(text\)/);
});

test('P2 RESEARCH: file_urls reach synthesis; failures disclosed', () => {
  const entry = read('base44/functions/chatWithLumina/entry.ts');
  assert.match(entry, /\.\.\.\(file_urls\?\.\length \? \{ file_urls \} : \{\}\)/);
  assert.match(entry, /vision_question: msgText/);
  assert.match(entry, /I also looked at your attached photo/);
  assert.match(entry, /could not read your attached file\/photo/);
  assert.match(entry, /researchDisclosure/);
  assert.match(entry, /researchFallthrough && researchDisclosure/);
  assert.match(entry, /not live-searched — it is based on your photo/);
});

test('REVIEWER: greeting prefix keeps Sacramento place', () => {
  for (const q of [
    'good morning, Sacramento weather',
    'hi there, Sacramento weather today',
    'thanks, Sacramento weather?',
    'good afternoon Sacramento weather',
    'hi, Sacramento, California weather',
    'hello, weather in Sacramento',
  ]) {
    assert.equal(ls.weatherPlace(q), 'Sacramento', q);
    assert.equal(ls.isWeatherQuery(q), true, q);
    assert.equal(ls.shouldLiveSearch(q, false), true, q);
    assert.doesNotMatch(ls.cleanSearchQuery(q), /good morning|hi there|thanks/i, q);
  }
  // Topical greeting compounds are not stripped.
  assert.equal(ls.cleanSearchQuery('hello kitty prices'), 'hello kitty prices');
  assert.equal(ls.cleanSearchQuery('good morning america show'), 'good morning america show');
});

test('REVIEWER: all-weather tires are not a weather query', () => {
  for (const q of [
    'all-weather tires',
    'all weather tires prices Toronto',
    'best all-weather tires',
    'all-weather tire prices in Toronto',
    'weatherproof jacket prices',
    'weather-resistant boots',
  ]) {
    assert.equal(ls.isWeatherQuery(q), false, q);
    assert.equal(ls.weatherPlace(q), '', q);
    // Product price asks auto-search as products (never as weather);
    // a bare product name with no price/search ask does not.
    assert.equal(ls.shouldLiveSearch(q, false), /prices/.test(q), q);
    assert.doesNotMatch(ls.rewriteSearchQuery(q, Date.parse('2026-12-26T17:00:00Z')), /December 26, 2026/, q);
  }
  // Explicit toggle still searches them as a product query.
  assert.equal(ls.shouldLiveSearch('all-weather tire prices in Toronto', true), true);
  // A real weather clause alongside the product still counts.
  assert.equal(ls.isWeatherQuery('weather in Toronto and all-weather tires'), true);
  assert.equal(ls.weatherPlace('weather in Toronto and all-weather tires'), 'Toronto');
});

test('REVIEWER VISION: advice destinations are not denials', () => {
  for (const t of [
    'Please upload the photo here to your listing.',
    'Please send the photo here to your team.',
    'Please share a photo with me on Facebook.',
    'Try uploading it again to the listing.',
    'Please upload it here in the listing editor.',
    'You should upload a photo to your listing to get more views.',
    'I recommend sending a photo to your insurer.',
    'Consider taking a photo of the damage for your records.',
    'Please attach a photo to the form.',
    'Please upload a photo of the damage to your insurance claim.',
    'The photo is blank and overexposed.',
  ]) assert.equal(lbc.isVisionDenial(t), false, t);
  // Advice plus an explicit denial is still a denial.
  assert.equal(lbc.isVisionDenial("I can't see the photo. Please upload it to your listing."), true);
});

test('REVIEWER VISION: missed denial forms are caught', () => {
  for (const t of [
    'No attachment came through.',
    "That image didn't come through.",
    'I only see text, no image.',
    'The attachment did not load for me.',
    'The image failed to load.',
    'Your attachment is not showing up.',
    'I cannot access the file you sent.',
    'Images are not supported here.',
    'This chat does not support images.',
    'I do not have vision capabilities.',
    'My vision is not available right now.',
    'The photo is blank on my end.',
    'All I see is a broken image icon.',
    'There is no picture in your message.',
    'There is no image in this chat.',
    'I do not see an attachment.',
    'You did not attach anything.',
    'Nothing was attached to your message.',
    'Please upload one so I can see it.',
    'Could you upload the photo?',
    'Can you share the image with me?',
    'Please provide the photo.',
    'I need you to upload the image.',
    'Without seeing the photo, I cannot tell.',
    'I would need to see the photo to answer.',
  ]) assert.equal(lbc.isVisionDenial(t), true, t);
});
