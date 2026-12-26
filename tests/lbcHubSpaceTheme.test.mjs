import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const read=p=>fs.readFileSync(p,'utf8');
test('LBC Hub logo palette space theme: dark blue, purple side, no teal/cyan/pink',()=>{
 const css=read('src/index.css');
 // Sampled from lbc-hub-app/public/brand/lbc-hub-logo-v2.png
 for(const hex of ['#08063d','#1931b7','#1360e7','#0a93fb','#712fb5','#550d9f','#350071']) assert.match(css,new RegExp(hex),hex);
 assert.match(css,/lbc-stars-drift/); assert.match(css,/prefers-reduced-motion/);
 assert.doesNotMatch(css,/#14b8a6|#06b6d4|#5eead4/);
 const tw=read('tailwind.config.js');
 assert.match(tw,/lbc-hub-logo-v2\.png/); assert.match(tw,/blue: lbcBlueThemed/); assert.match(tw,/purple: lbcPurpleThemed/);
 assert.doesNotMatch(tw,/lbcTeal|lbcCyan|#14b8a6|#06b6d4/);
 for(const d of ['src/components/landing','src/components/chat']) for(const f of fs.readdirSync(d)) assert.doesNotMatch(read(`${d}/${f}`),/pink-|teal-|cyan-/,f);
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

test('logo has no black box: transparent frame + screen blend into space',()=>{
 const logo=read('src/components/brand/BrandLogo.jsx');
 assert.match(logo,/bg-transparent/); assert.doesNotMatch(logo,/bg-black/);
 const css=read('src/index.css');
 assert.match(css,/\.brand-logo-img \{ mix-blend-mode: screen;/);
 assert.match(css,/\.brand-logo-frame \{ position: relative; background: transparent; \}/);
});
