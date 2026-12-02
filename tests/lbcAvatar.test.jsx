// The avatar's states are real: each one animates its own parts, the static
// state carries no motion at all, and every state is a single inline SVG.
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { test, beforeAll } from 'vitest';

let LbcAvatar;
let html;

beforeAll(async () => {
  // The shared UI helpers read `window` at module load; give the renderer the
  // minimum a browser-less render needs before the component is imported.
  globalThis.window = globalThis.window || {
    self: {},
    top: {},
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  };
  LbcAvatar = (await import('../src/components/brand/LbcAvatar.jsx')).default;
  html = (state) => renderToStaticMarkup(React.createElement(LbcAvatar, { state, size: 32 }));
});

test('thinking glances, speaking talks, listening attends', () => {
  assert.match(html('thinking'), /animate-lbc-glance/);
  assert.match(html('speaking'), /animate-lbc-talk/);
  assert.match(html('listening'), /animate-lbc-listen/);
});

test('idle breathes and blinks with a gentle smile', () => {
  const idle = html('idle');
  assert.match(idle, /animate-lbc-breathe/);
  assert.match(idle, /animate-lbc-blink/);
  assert.match(idle, /animate-lbc-smile/);
});

test('laughing shows happy eyes and an open smile', () => {
  const laughing = html('laughing');
  assert.match(laughing, /animate-lbc-laugh/);
  // Happy eye arcs replace the round eyes.
  assert.equal((laughing.match(/<rect[^>]*rx="2.7"/g) || []).length, 0);
});

test('the static fallback renders the character with no animation at all', () => {
  const still = html('static');
  assert.match(still, /<svg/);
  assert.equal(/animate-lbc-/.test(still), false);
});

test('an unknown state falls back to idle rather than breaking', () => {
  assert.match(html('nonsense'), /animate-lbc-breathe/);
});