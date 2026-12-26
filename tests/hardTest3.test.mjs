import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const ls=await import('../base44/shared/liveSearch.ts');
test('Toronto weather relevance filters Sacramento dictionary Amazon',()=>{
 const src=[{title:'Sacramento weather',url:'https://weather.com/sacramento',snippet:'Sacramento forecast'},
 {title:'today definition',url:'https://dictionary.com/today',snippet:'today meaning'},
 {title:'Amazon today deals',url:'https://amazon.ca/today',snippet:'shop today'},
 {title:'Toronto weather forecast',url:'https://weather.gc.ca/toronto',snippet:'Toronto temperature forecast'}];
 assert.deepEqual(ls.filterRelevantSources('Toronto weather today',src).map(s=>s.url),['https://weather.gc.ca/toronto']);
});
test('date line and rewrite use Dec 26 2026 not 2027',()=>{
 const now=Date.parse('2026-12-26T22:00:00Z');
 assert.match(ls.currentDateLine(now,'America/Toronto'),/December 26, 2026/);
 assert.match(ls.rewriteSearchQuery('Toronto weather today',now,'America/Toronto'),/December 26, 2026/);
});
test('hosted weather uses Open-Meteo deterministic source',async()=>{
 const fetchFn=async(url)=>({ok:true,json:async()=>String(url).includes('geocoding')?{results:[{name:'Toronto',latitude:43.7,longitude:-79.38}]}:{timezone:'America/Toronto',current:{time:'2026-12-26T17:00',temperature_2m:-2,apparent_temperature:-7,relative_humidity_2m:70,wind_speed_10m:15},daily:{temperature_2m_max:[0],temperature_2m_min:[-6],precipitation_probability_max:[20]}}});
 const out=await ls.hostedLiveSearch('Toronto weather today',fetchFn);
 assert.equal(out.length,1); assert.match(out[0].snippet,/Toronto weather.*-2°C/);
});
test('photo preview and vision wiring',()=>{
 assert.match(read('src/pages/Converse.jsx'),/previewUrl: a\.previewUrl/);
 assert.match(read('src/components/chat/MessageAttachments.jsx'),/a\.previewUrl \|\| a\.url/);
 assert.match(read('src/components/chat/Composer.jsx'),/res\?\.file_uri/); assert.match(read('src/components/chat/Composer.jsx'),/Array\.from\(e\.target\.files/);
 assert.match(read('base44/shared/lbcAi.ts'),/never say no photo was attached/);
 assert.match(read('base44/shared/lbcAi.ts'),/CreateFileSignedUrl/);
});
test('builder shop fallback reload and real save error',()=>{
 assert.match(read('base44/functions/orchestrateBuild/entry.ts'),/fallbackHtml\(message\)/);
 assert.match(read('base44/functions/orchestrateBuild/entry.ts'),/Featured tires/);
 assert.match(read('base44/functions/orchestrateBuild/entry.ts'),/build_error/);
 assert.match(read('src/pages/Build.jsx'),/lbc-build-active/);
 assert.match(read('src/pages/Build.jsx'),/Could not finish saving/);
 assert.match(read('src/pages/Build.jsx'),/lbc-build-draft/);
});
