import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path';
const read = p => fs.readFileSync(p, 'utf8');
function jsxFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? jsxFiles(path.join(dir, e.name)) : (e.name.endsWith('.jsx') ? [path.join(dir, e.name)] : []));
}
// Every in-app logo surface: splash, sidebar, header pill, mobile header,
// drawer, chat sidebar/empty state, landing nav/hero/footer, login,
// converse, privacy. All go through BrandLogo — no raw logo <img> bypass.
test('all logo uses go through BrandLogo, no dark tile wrappers', () => {
  const users = jsxFiles('src').filter(f => read(f).includes('BrandLogo'));
  for (const must of ['src/App.jsx', 'src/components/layout/AppShell.jsx', 'src/components/chat/ChatSidebar.jsx',
    'src/components/chat/ChatEmptyState.jsx', 'src/components/landing/LandingNavbar.jsx',
    'src/components/landing/LandingHero.jsx', 'src/components/landing/LandingFooter.jsx',
    'src/pages/Login.jsx', 'src/pages/Converse.jsx', 'src/pages/PrivacyPolicy.jsx'])
    assert.ok(users.includes(must), must);
  for (const f of users) {
    assert.doesNotMatch(read(f), /bg-(black|zinc-9|slate-9|gray-9|neutral-9)/, f);
    if (!f.endsWith('BrandLogo.jsx'))
      assert.doesNotMatch(read(f), /lbc-builder|brand-logo-img/, `${f} bypasses BrandLogo`);
  }
  const shell = read('src/components/layout/AppShell.jsx');
  assert.match(shell, /rounded-full bg-transparent px-3 py-1/); // header pill: no dark tile
  assert.doesNotMatch(shell, /bg-background\/80 backdrop-blur/);
});
test('wrapper is un-isolated so screen blend reaches the backdrop; LED glow + stars on frame', () => {
  const css = read('src/index.css');
  const led = css.slice(css.indexOf('In-app logo LED blend fix'));
  assert.ok(led.length > 500, 'LED block present');
  // No isolation on wrapper: animation/transform/filter/will-change off
  assert.match(led, /\.brand-logo-live,\.brand-logo-living,\.brand-logo-speaking,[\s\S]*?animation:none!important;transform:none;filter:none;will-change:auto;isolation:auto/);
  // Motion lives on the img (same element as the blend), never drop-shadow
  assert.match(led, /\.brand-logo-live \.brand-logo-img\{mix-blend-mode:screen!important;background:transparent!important;\s*animation:brand-logo-led-breathe/);
  assert.match(led, /brand-logo-living \.brand-logo-img\{animation:brand-logo-led-float/);
  assert.match(led, /brand-logo-speaking \.brand-logo-img\{animation:brand-logo-led-speak/);
  assert.doesNotMatch(led, /filter:[^;}]*drop-shadow/);
  // Transparent frame: LED radial glow + star specks, laser vars for Ultra
  assert.match(led, /\.brand-logo-live \.brand-logo-frame\{[^}]*border-radius:9999px;background-color:transparent/);
  assert.match(led, /radial-gradient\(circle at 50% 50%,var\(--logo-glow/);
  assert.match(led, /\.brand-logo-variant-ultra\.brand-logo-theme-laser \.brand-logo-frame\{[\s\S]*?rgba\(57,255,20,\.30\)[^}]*rgba\(22,201,60,\.16\)[^}]*rgba\(10,92,30,\.07\)/);
  assert.ok((led.match(/radial-gradient\(1(\.5)?px 1(\.5)?px at/g) || []).length >= 10, 'star specks');
  // Laser identity unchanged; other variants keep own colours
  assert.match(css, /\.brand-logo-variant-ultra\.brand-logo-theme-laser\{--logo-core:#39FF14;--logo-branch:#16c93c;--logo-side:#0a5c1e/);
  assert.match(css, /\.brand-logo-variant-hub\{--logo-core:#0a7fb8/);
  assert.match(css, /\.brand-logo-variant-auto\{--logo-core:#b85c00/);
  assert.match(css, /\.brand-logo-variant-protocol\{--logo-core:#3a0a9e/);
  const logo = read('src/components/brand/BrandLogo.jsx');
  assert.match(logo, /rounded-full/); assert.doesNotMatch(logo, /rounded-lg|bg-black/);
  assert.match(logo, /\{\(theme === 'laser' \|\| theme === 'new-year'\) && \(/); // sparkles at small sizes too
});
