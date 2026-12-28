import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const ls=await import('../base44/shared/liveSearch.ts');
const am=await import('../base44/shared/attachmentMetadata.ts');

const weatherFetch=async(url)=>({ok:true,json:async()=>String(url).includes('geocoding')
  ?{results:[{name:'Toronto',latitude:43.65,longitude:-79.38,country_code:'CA'}]}
  :{timezone:'America/Toronto',current:{time:'2026-12-26T17:00',temperature_2m:-2,apparent_temperature:-7,relative_humidity_2m:70,wind_speed_10m:15,weather_code:73},daily:{temperature_2m_max:[0],temperature_2m_min:[-6],precipitation_probability_max:[20]}}});

test('weather place parsing hard-test phrasings',()=>{
  assert.equal(ls.weatherPlace("What is today's date in Toronto and what is the current weather there? Please cite your sources"),'Toronto');
  assert.equal(ls.weatherPlace('Toronto weather today with sources cited'),'Toronto');
  assert.equal(ls.weatherPlace('current weather in Toronto, Ontario, Canada'),'Toronto');
  assert.equal(ls.weatherPlace('is it raining in Toronto'),'Toronto');
  assert.equal(ls.weatherPlace('weather today','America/Toronto'),'Toronto');
  assert.ok(ls.isWeatherQuery('is it raining in Toronto'));
});

test('deterministic weather answer carries condition + citations, no LLM',async()=>{
  const sources=await ls.weatherSource('Toronto weather today',weatherFetch,'America/Toronto');
  assert.equal(sources.length,1);
  const ans=ls.deterministicWeatherAnswer(sources,Date.parse('2026-12-26T22:00:00Z'),'America/Toronto');
  assert.match(ans,/-2°C \(snow\)/); assert.match(ans,/Sources:/); assert.match(ans,/open-meteo\.com/);
});

test('weather runs before grounded InvokeLLM in lbcAi',()=>{
  const s=read('base44/shared/lbcAi.ts');
  assert.doesNotMatch(s,/integrations\.Core\.InvokeLLM\(/);
  assert.match(s,/provider: 'open-meteo'/);
  assert.match(s,/deterministicWeatherAnswer\(sources/);
});

test('inline photo sanitize: magic bytes, mime, size, count',()=>{
  const png='data:image/png;base64,'+Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1,2,3]).toString('base64');
  const jpg='data:image/jpeg;base64,'+Buffer.from([0xff,0xd8,0xff,0xe0,1,2,3]).toString('base64');
  assert.deepEqual(am.sanitizeInlineImages([png,jpg]),[png,jpg]);
  assert.deepEqual(am.sanitizeInlineImages(['data:image/png;base64,'+Buffer.from('not a png at all').toString('base64')]),[]);
  assert.deepEqual(am.sanitizeInlineImages(['data:text/html;base64,PHNjcmlwdD4=']),[]);
  assert.deepEqual(am.sanitizeInlineImages(['https://evil.example/x.png']),[]);
  assert.equal(am.sanitizeInlineImages([png,png,png,png]).length,3);
  assert.deepEqual(am.sanitizeInlineImages(['data:image/jpeg;base64,'+'A'.repeat(1000000)]),[]);
});

test('inline photo metadata stored without base64',()=>{
  const out=am.normalizeAttachments([{name:'cat.jpg',mime:'image/jpeg',kind:'image',inline:true,size:123}],[]);
  assert.equal(out.length,1); assert.equal(out[0].url,'inline-photo'); assert.equal(out[0].kind,'image');
});

test('composer photos inline, no Base44 UploadFile for images',()=>{
  const c=read('src/components/chat/Composer.jsx');
  assert.match(c,/inlinePhoto/); assert.match(c,/toDataURL\('image\/jpeg'/); assert.match(c,/previewUrl: dataUrl/);
  assert.ok(c.indexOf('if (isImage) return inlinePhoto(file)') < c.indexOf('integrations.Core.UploadFile'));
  const v=read('src/pages/Converse.jsx');
  assert.match(v,/inline_images: inlineImages/); assert.match(v,/serverAttachmentMeta/);
  const e=read('base44/functions/chatWithLumina/entry.ts');
  assert.match(e,/sanitizeInlineImages\(inlineImagesRaw\)/);
  const a=read('base44/shared/lbcAi.ts');
  assert.match(a,/sanitizeInlineImages\(params\.inline_images\)/);
});

test('reviewer send-back cases',()=>{
  assert.equal(ls.weatherPlace('is it raining in ottawa'),'ottawa');
  assert.equal(ls.weatherPlace('weather in Toronto tonight'),'Toronto');
  assert.equal(ls.weatherPlace('weather in Charlottetown today'),'Charlottetown');
  assert.equal(ls.isWeatherQuery('snow tires price in Toronto'),false);
  assert.equal(ls.isWeatherQuery('wind turbine price in Toronto today'),false);
  const e=read('base44/functions/chatWithLumina/entry.ts');
  assert.match(e,/shouldLiveSearch/); assert.match(e,/isWeatherQuery/); assert.match(e,/droppedInline/); assert.match(e,/generateLbcImage/);
  const c=read('src/pages/Converse.jsx');
  assert.ok(c.includes('live_search: liveSearch,')); // toggle only; server auto-searches weather/search/cite
});

test('invokeLbcAi weather executes deterministic, InvokeLLM never called',async()=>{
  const { invokeLbcAi } = await import('../base44/shared/lbcAi.ts');
  let invokeCalls=0; const client={integrations:{Core:{InvokeLLM:async()=>{invokeCalls++;throw new Error('credits out')}}}};
  const realFetch=globalThis.fetch;
  globalThis.fetch=async(url)=>String(url).includes('open-meteo')
    ? {ok:true,json:async()=>({timezone:'America/Toronto',current:{time:'2026-12-26T17:00',temperature_2m:-2,apparent_temperature:-7,relative_humidity_2m:70,wind_speed_10m:15,weather_code:73},daily:{temperature_2m_max:[0],temperature_2m_min:[-6],precipitation_probability_max:[20]}})}
    : realFetch(url);
  try{
    let status; const out=await invokeLbcAi(client,{prompt:'Toronto weather today',add_context_from_internet:true,live_search_query:'Toronto weather today',timezone:'America/Toronto',onLiveSearchStatus:s=>status=s});
    assert.match(out,/-2°C/); assert.match(out,/Sources:/); assert.equal(invokeCalls,0);
    assert.equal(status.used,true); assert.equal(status.provider,'open-meteo');
  } finally { globalThis.fetch=realFetch; }
  assert.equal(ls.weatherPlace('how is the weather','America/Toronto'),'Toronto');
  assert.doesNotMatch(read('base44/shared/lbcAi.ts'),/integrations\.Core\.InvokeLLM\(/);
  assert.doesNotMatch(read('base44/functions/chatWithLumina/entry.ts'),/GenerateImage/);
  assert.match(read('base44/shared/lbcImage.ts'),/lbc-ai-api\.vercel\.app\/v1\/image/);
});

test('next page loading: lazy retry, boundary, auth timeout',()=>{
  assert.match(read('src/lib/lazyRetry.js'),/reloadOnceForChunk/);
  assert.match(read('src/App.jsx'),/lazyRetry\(\(\) => import\('@\/pages\/Studio'\)\)/);
  assert.match(read('src/App.jsx'),/<ErrorBoundary/);
  assert.match(read('src/main.jsx'),/vite:preloadError/);
  assert.match(read('src/lib/AuthContext.jsx'),/withTimeout\(base44\.auth\.me\(\)\)/);
});

test('builder preview navigation stays inside iframe',()=>{
  const pp=read('src/components/build/PreviewPane.jsx');
  assert.match(pp,/withPreviewNavGuard/); assert.match(pp,/data-page/); assert.match(pp,/lbc-preview-detail/);
  assert.match(pp,/e\.preventDefault\(\)/);
  assert.match(read('base44/functions/orchestrateBuild/entry.ts'),/NEVER link to \/products/);
  assert.match(read('base44/functions/chatWithLumina/entry.ts'),/inline_images\.length > 0 \|\| droppedInline/);
  assert.match(read('base44/shared/chatTools.ts'),/data:image/);
  assert.match(read('base44/shared/lbcImage.ts'),/Reference image format not supported/);
});
