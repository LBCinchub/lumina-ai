import test from 'node:test';
import assert from 'node:assert/strict';
import { INTRO, LAST_UPDATED, POLICY_SECTIONS } from '../src/components/privacy/policySections.js';

test('privacy policy covers the Chrome extension for store review', () => {
  assert.match(INTRO, /Browser Agent Chrome extension/);
  const section = POLICY_SECTIONS.find((s) => s.title.includes('Chrome Extension'));
  assert.ok(section, 'extension privacy section exists');
  const text = JSON.stringify(section);
  for (const needle of [
    'lbcExtensionPlan',
    'lbc-ai-api.vercel.app',
    'Limited Use',
    'Chrome Web Store User Data Policy',
    'does not record or store audio',
    'local extension storage',
    'revocable at any time',
    'December 24, 2026',
    'Tarek@LBC.Network',
  ]) assert.ok(text.includes(needle), `mentions ${needle}`);
  assert.equal(LAST_UPDATED, 'December 24, 2026');
  assert.ok(!text.includes('[TO CONFIRM'), 'no placeholders remain');
});
