import { test, expect } from 'vitest';
import { TRUSTED_ORIGIN, trustedAppUrl, isTrustedUrl, trustedLinkOrNull } from '../base44/shared/trustedLinks.ts';

test('links are only ever built on the trusted origin', () => {
  expect(TRUSTED_ORIGIN).toBe('https://lbchub.site');
  expect(trustedAppUrl()).toBe('https://lbchub.site/');
  expect(trustedAppUrl('digest')).toBe('https://lbchub.site/digest');
  expect(trustedAppUrl('/settings?tab=memory')).toBe('https://lbchub.site/settings?tab=memory');
});

test('untrusted URLs are rejected', () => {
  expect(isTrustedUrl('https://lbchub.site/')).toBe(true);
  expect(isTrustedUrl('https://www.lbchub.site/calls')).toBe(true);
  expect(isTrustedUrl('http://lbchub.site/')).toBe(false);
  expect(isTrustedUrl('https://lbchub.site.evil.invalid/')).toBe(false);
  expect(isTrustedUrl('https://evil.invalid/?next=lbchub.site')).toBe(false);
  expect(isTrustedUrl('javascript:alert(1)')).toBe(false);
  expect(isTrustedUrl('')).toBe(false);
  expect(isTrustedUrl(null)).toBe(false);
  expect(trustedLinkOrNull('https://evil.invalid/x')).toBeNull();
  expect(trustedLinkOrNull('https://lbchub.site/x')).toBe('https://lbchub.site/x');
});