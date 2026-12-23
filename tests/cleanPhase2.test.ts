// Phase 2 clean guard: no duplicate chat/hero entries, Settings grouped,
// Projects title, voice dropdown deduped. Plain node script (like cleanNav).
import { readFileSync } from 'node:fs';
import { englishVoices } from '../src/lib/humanVoice.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const header = read('src/components/chat/ChatHeader.jsx');
for (const gone of ["label: 'Image'", "label: 'Context'", "label: 'To Tasks'"]) {
  if (header.includes(gone)) throw new Error('duplicate/unclear chat tool still present: ' + gone);
}
for (const keep of ["label: 'Export Chat'", "label: 'Memory'", 'Voice Chat']) {
  if (!header.includes(keep)) throw new Error('chat tool missing: ' + keep);
}

const hero = read('src/components/chat/ChatEmptyState.jsx');
for (const gone of ['Image Studio', 'Start An Autopilot Task', 'Build Your Context']) {
  if (hero.includes(gone)) throw new Error('hero duplicates a tab: ' + gone);
}

const settings = read('src/pages/Settings.jsx');
for (const id of ['ai', 'voice', 'security', 'connected', 'memory']) {
  if (!settings.includes(`id: '${id}'`) || !settings.includes(`id="${id}"`)) {
    throw new Error('settings section nav missing: ' + id);
  }
}
if (!settings.includes('sticky')) throw new Error('settings nav not sticky');
if (settings.includes('to="/twin"')) throw new Error('My Twin duplicated in Settings (it lives in More)');

const dash = read('src/pages/Dashboard.jsx');
if (!dash.includes('>Projects</h1>') || dash.includes('>LBC Operations</h1>')) {
  throw new Error('Projects page title not fixed');
}

const devices = read('src/components/settings/DevicesSection.jsx');
if (!devices.includes('slice(0, 5)') || !devices.includes('Show all')) throw new Error('devices not collapsed');
const memory = read('src/components/settings/MemorySection.jsx');
if (!memory.includes('slice(0, 10)') || !memory.includes('Show all')) throw new Error('memory not collapsed');

const services = read('src/pages/ConnectedServices.jsx');
if (!services.includes('one directory for connection status')) throw new Error('services status label missing');
if (!services.includes('does not mean your accounts are disconnected')) throw new Error('services error label missing');

const dup = englishVoices([
  { name: 'Samantha', lang: 'en-US' },
  { name: 'Samantha', lang: 'en-US', default: true },
  { name: 'Daniel', lang: 'en-GB' },
  { name: 'Daniel', lang: 'en-GB' },
  { name: 'Amelie', lang: 'fr-FR' },
]);
if (dup.length !== 2 || !dup[0].default) throw new Error('voice dedupe failed: ' + JSON.stringify(dup));

console.log('cleanPhase2 ok');
