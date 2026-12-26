import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const read=p=>fs.readFileSync(p,'utf8');
test('logo palette space theme, no pink/purple landing/chat',()=>{
 const css=read('src/index.css'); assert.match(css,/#14b8a6/); assert.match(css,/#06b6d4/); assert.match(css,/lbc-stars-drift/); assert.match(css,/prefers-reduced-motion/);
 for(const d of ['src/components/landing','src/components/chat']) for(const f of fs.readdirSync(d)) assert.doesNotMatch(read(`${d}/${f}`),/pink-|purple-/,f);
});
test('entry points and market',()=>{
 assert.match(read('src/components/landing/LandingHero.jsx'),/Browser Agent/);
 assert.match(read('src/components/landing/LandingMarket.jsx'),/\$LBC token lives on Solana/);
 assert.match(read('src/components/layout/navConfig.js'),/to: '\/github'/);
 assert.match(read('src/components/layout/NavSections.jsx'),/PRIMARY_NAV/);
});
test('speech text strips markers/code/urls',async()=>{
 const src=read('src/hooks/useSpeechOutput.js');
 assert.match(src,/speechText/); assert.match(src,/__CONNECT__/);
 assert.doesNotMatch(read('src/hooks/useCallTurns.js'),/fresh = last && last\.id !== lastSpokenIdRef\.current && !String/);
});
