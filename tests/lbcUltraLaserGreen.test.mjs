import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const read=p=>fs.readFileSync(p,'utf8');
test('Ultra laser green is default, no black box, stars',()=>{
 const logo=read('src/components/brand/BrandLogo.jsx'); const css=read('src/index.css');
 assert.match(logo,/theme = 'laser'/); assert.match(logo,/variant = 'ultra'/);
 assert.match(logo,/core: '#39FF14', branch: '#16c93c', side: '#0a5c1e'/);
 assert.match(logo,/bg-transparent/); assert.doesNotMatch(logo,/bg-black/);
 assert.match(css,/\.brand-logo-variant-ultra\.brand-logo-theme-laser\{--logo-core:#39FF14;--logo-branch:#16c93c;--logo-side:#0a5c1e/);
 assert.match(css,/brand-logo-variant-ultra\.brand-logo-theme-laser \.brand-logo-img\{filter:hue-rotate\(-58deg\)[^}]*mix-blend-mode:screen/);
 for(const k of ['breathe','float','speak']){const m=css.match(new RegExp(`@keyframes brand-logo-laser-${k}\\{[^@]*`));assert.ok(m,k);assert.doesNotMatch(m[0],/drop-shadow/,k);}
 assert.match(css,/\.brand-logo-live \.brand-logo-img\{mix-blend-mode:screen!important[^}]*animation:brand-logo-led-breathe/);
 assert.match(css,/body:has\(\.brand-logo-variant-ultra\):not\(:has\(\.brand-logo-variant-hub/);
 assert.match(css,/--primary:111 85% 42%/); assert.match(css,/--ring:111 100% 54%/);
 assert.match(css,/rgba\(57,255,20,\.75\)/); // laser stars
});
test('other LBC colours unchanged: Hub blue/purple, Auto orange, Protocol purple',()=>{
 const logo=read('src/components/brand/BrandLogo.jsx');
 for(const hex of ['#11f6ff','#1036d6','#300274','#ff9d00','#f95f01','#fe3600','#510fda','#9a60f0','#cca4fe']) assert.match(logo,new RegExp(hex),hex);
});
test('theme-color and avatar ring laser',()=>{
 assert.match(read('index.html'),/theme-color" content="#020a02"/);
 assert.match(read('public/manifest.json'),/"theme_color": "#020a02"/);
 assert.match(read('src/components/layout/AppShell.jsx'),/ring-\[#39FF14\]/);
 assert.doesNotMatch(read('src/components/layout/AppShell.jsx'),/ring-purple/);
});
