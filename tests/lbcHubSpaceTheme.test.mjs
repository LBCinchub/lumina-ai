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

test('every LBC logo variant blends into matching space colours',()=>{
 const logo=read('src/components/brand/BrandLogo.jsx');
 for(const v of ['hub','ultra','auto','protocol']) assert.match(logo,new RegExp(`${v}: \\{`),v);
 for(const hex of ['#11f6ff','#1036d6','#300274','#39FF14','#16c93c','#0a5c1e','#ff9d00','#f95f01','#fe3600','#510fda','#9a60f0','#cca4fe']) assert.match(logo,new RegExp(hex),hex);
 assert.match(logo,/brand-logo-variant-\$\{variant\}/);
 const css=read('src/index.css');
 for(const v of ['hub','ultra','auto','protocol']){
  assert.match(css,new RegExp(`\\.brand-logo-variant-${v}\\s*\\{`),v);
  assert.match(css,new RegExp(`\\.lbc-logo-space-${v}\\s*\\{`),v);
 }
 assert.match(read('docs/lbc-logo-inventory.md'),/lbc-auto-logo-v1\.png/);
});

test('Ultra is not Hub colour: default variant ultra, separated',()=>{const l=read('src/components/brand/BrandLogo.jsx');assert.match(l,/variant = 'ultra'/);assert.match(l,/NOT the LBC Hub logo/);assert.doesNotMatch(l,/variant = 'hub'/);});

test('whole app wallpaper: Ultra laser-green dark space, glass all pages, variants',()=>{
 const css=read('src/index.css');
 assert.match(css,/Whole-app LBC Ultra wallpaper/); assert.match(css,/#010208/);
 assert.match(css,/--lbc-nebula-a:rgba\(57,255,20/); assert.match(css,/\.bg-background,\.bg-card,\.bg-popover,\.bg-sidebar/);
 assert.match(css,/body:has\(\.brand-logo-variant-auto\)/); assert.match(css,/body:has\(\.brand-logo-variant-protocol\)/);
 assert.match(css,/\.lbc-theme-auto/); assert.match(css,/\.lbc-theme-protocol/);
});
