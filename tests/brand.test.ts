import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('visible brand name is LBC Ultra AI with a prominent logo', () => {
  expect(read('src/components/layout/AppShell.jsx')).toContain('LBC Ultra AI');
  expect(read('src/components/landing/LandingNavbar.jsx')).toContain('LBC ULTRA AI');
  expect(read('src/components/landing/LandingHero.jsx')).toContain('BrandLogo size={128}');
  expect(read('src/components/landing/LandingHero.jsx')).toContain('LBC Ultra AI');
  expect(read('src/pages/Login.jsx')).toContain('BrandLogo size={96}');
  expect(read('index.html')).toContain('<title>LBC Ultra AI');
  expect(read('src/components/brand/BrandLogo.jsx')).toContain("alt = 'LBC Ultra AI'");
});
