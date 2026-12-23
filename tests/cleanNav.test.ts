// Clean navigation guard: 5 tabs, one name each, no duplicate routes in nav.
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../src/components/layout/navConfig.js', import.meta.url), 'utf8');
const routes = [...src.matchAll(/to: '([^']+)'/g)].map(m => m[1]);
const dup = routes.filter((r, i) => routes.indexOf(r) !== i);
if (dup.length) throw new Error('duplicate nav routes: ' + dup.join(','));
for (const label of ['Chat', 'Studio', 'Agents', 'Tasks']) {
  if (!src.includes(`label: '${label}'`)) throw new Error('missing tab ' + label);
}
for (const gone of ["label: 'Build'", "label: 'Autopilot Dashboard'", "label: 'My Agents'", "label: 'LBC Studio'"]) {
  if (src.includes(gone)) throw new Error('duplicate label still in nav: ' + gone);
}
console.log('cleanNav ok', routes.join(' '));
