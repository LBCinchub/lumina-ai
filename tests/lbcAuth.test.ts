import { test, expect } from 'vitest';
import { safeFromUrl, validateEmail, validatePassword, authErrorMessage } from '../src/lib/lbcAuth.js';

test('post-login destination stays on lbchub.site', () => {
  expect(safeFromUrl('/projects')).toBe('/projects');
  expect(safeFromUrl('/services?x=1#top')).toBe('/services?x=1#top');
  expect(safeFromUrl('https://lbchub.site/agents')).toBe('/agents');
  expect(safeFromUrl('https://evil.example/phish')).toBe('/');
  expect(safeFromUrl('//evil.example/phish')).toBe('/');
  expect(safeFromUrl('/SignIn')).toBe('/');
  expect(safeFromUrl('')).toBe('/');
  expect(safeFromUrl(null)).toBe('/');
});

test('email and password validation is plain-language', () => {
  expect(validateEmail('')).toMatch(/enter/i);
  expect(validateEmail('not-an-email')).toMatch(/complete/i);
  expect(validateEmail('a@b.co')).toBeNull();
  expect(validatePassword('')).toMatch(/enter/i);
  expect(validatePassword('short', { registering: true })).toMatch(/8 characters/i);
  expect(validatePassword('short')).toBeNull();
  expect(validatePassword('longenough', { registering: true })).toBeNull();
});

test('auth failures never echo credentials or claim success', () => {
  const msg = authErrorMessage({ status: 401, message: 'Invalid credentials' }, 'login');
  expect(msg).toMatch(/not accepted/i);
  expect(authErrorMessage({ message: 'OTP expired' }, 'otp')).toMatch(/code/i);
  expect(authErrorMessage({ status: 429 }, 'login')).toMatch(/too many/i);
  expect(authErrorMessage(new Error('boom'), 'login')).toMatch(/did not complete/i);
});
