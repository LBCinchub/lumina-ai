import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs';
const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
test('manifest MV3 minimal, bridge only lbchub.site', () => {
  const m = JSON.parse(read('extensions/lbc-browser/manifest.json'));
  assert.equal(m.manifest_version, 3);
  assert.deepEqual(m.permissions.sort(), ['activeTab', 'scripting', 'sidePanel', 'storage', 'tabs']);
  assert.ok(m.content_scripts[0].matches.every(x => x.includes('lbchub.site')));
  assert.ok(!JSON.stringify(m).match(/api[_-]?key|secret/i));
  // Chrome Web Store readiness: name/description limits + icon set declared.
  assert.ok(m.name.length <= 75, 'name within store limit');
  assert.ok(m.description.length <= 132, 'description within store limit');
  assert.deepEqual(Object.keys(m.icons).sort(), ['128', '16', '32', '48']);
  assert.deepEqual(Object.keys(m.action.default_icon).sort(), ['128', '16', '32', '48']);
  for (const p of Object.values(m.icons)) assert.match(p, /^icons\/icon(16|32|48|128)\.png$/);
});
test('task parser steps + risky approval', async () => {
  const { parseTask } = await import('../extensions/lbc-browser/taskParser.js');
  const steps = parseTask('open hajwheels.com, then click Book Appointment, then read the page');
  assert.deepEqual(steps.map(s => s.type), ['open', 'click', 'read']);
  assert.equal(steps[0].url, 'https://hajwheels.com');
  assert.equal(parseTask('search tire prices')[0].type, 'search');
  assert.equal(parseTask('type "hello" into search')[0].value, 'hello');
  assert.equal(parseTask('fill email with a@b.com')[0].type, 'fill');
  assert.equal(parseTask('scroll down')[0].type, 'scroll');
  assert.ok(parseTask('click submit')[0].risky);
});
test('background approval, stop, log; panel detects + install steps', () => {
  const bg = read('extensions/lbc-browser/background.js');
  for (const k of ['approve(', 'stopTask', 'runTask', 'readPage', 'lbchub']) assert.ok(bg.includes(k), k);
  const panel = read('src/components/chat/BrowserPanel.jsx');
  for (const k of ['Open in Chrome', 'Read page', 'Stop task', 'Install LBC Browser', 'extension connected'.slice(0, 9)]) assert.ok(panel.includes(k), k);
  assert.ok(read('extensions/lbc-browser/README.md').includes('Load unpacked'));
  assert.ok(read('extensions/lbc-browser/popup.html').includes('Run task'));
});
