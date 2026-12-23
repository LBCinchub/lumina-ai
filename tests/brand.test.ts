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

test('living logo moves gently and pulses while the voice speaks', () => {
  const logo = read('src/components/brand/BrandLogo.jsx');
  const css = read('src/index.css');
  const voice = read('src/lib/humanVoice.js');
  expect(logo).toContain('brand-logo-living');
  expect(logo).toContain('brand-logo-speaking');
  expect(logo).toContain('VOICE_SPEAKING_EVENT');
  expect(css).toContain('@keyframes brand-logo-float');
  expect(css).toContain('@keyframes brand-logo-shimmer');
  expect(css).toContain('@keyframes brand-logo-ring');
  expect(css).toContain('prefers-reduced-motion');
  expect(voice).toContain("VOICE_SPEAKING_EVENT = 'lbc:voice-speaking'");
  expect(voice).toContain('setVoiceSpeaking');
});

test('new-year living logo theme is reusable across the ecosystem', () => {
  const logo = read('src/components/brand/BrandLogo.jsx');
  const css = read('src/index.css');
  expect(logo).toContain("theme = 'new-year'");
  expect(logo).toContain('brand-logo-sparkles');
  expect(logo).toContain('Reusable across the LBC ecosystem');
  expect(css).toContain('.brand-logo-theme-new-year');
  expect(css).toContain('@keyframes brand-logo-firework');
  expect(css).toContain('@keyframes brand-logo-twinkle');
});

test('logo circle waves expand and fade continuously, stronger while speaking', () => {
  const logo = read('src/components/brand/BrandLogo.jsx');
  const css = read('src/index.css');
  expect(logo).toContain('brand-logo-waves');
  expect(css).toContain('@keyframes brand-logo-wave');
  expect(css).toContain('.brand-logo-waves i');
  expect(css).toContain('.brand-logo-speaking .brand-logo-waves i');
});

test('premium living-space theme drifts behind app, landing and login', () => {
  const css = read('src/index.css');
  expect(css).toContain('@keyframes lbc-nebula-drift');
  expect(css).toContain('@keyframes lbc-stars-drift');
  expect(css).toContain('lbc-space-shell');
  expect(css).toContain('lbc-space-surface');
  expect(css).toContain("data-lbc-voice-speaking='true'");
  expect(read('src/components/layout/AppShell.jsx')).toContain('lbc-space-shell');
  expect(read('src/pages/Landing.jsx')).toContain('lbc-space-surface');
  expect(read('src/pages/Login.jsx')).toContain('lbc-space-surface');
});
