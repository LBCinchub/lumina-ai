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
  // v2.0.1 properness: version consistent everywhere, branded accessible UI,
  // disclosure prominent, chips, aria-live log, planner errors visible.
  const m2 = JSON.parse(read('extensions/lbc-browser/manifest.json'));
  assert.equal(m2.version, '2.0.1');
  assert.ok(read('extensions/lbc-browser/content.js').includes("VERSION = '2.0.1'"));
  assert.ok(bg.includes("version: '2.0.1'"));
  for (const f of ['sidepanel.html', 'popup.html']) {
    const h = read('extensions/lbc-browser/' + f);
    for (const k of ['ui.css', 'aria-live', 'Your data:', 'data-task=', 'Grant page access', 'id="stop"', 'v2.0.1']) assert.ok(h.includes(k), f + ' ' + k);
  }
  const sp = read('extensions/lbc-browser/sidepanel.js');
  for (const k of ['Starting', 'plan.error', 'taskStatus', 'setBusy']) assert.ok(sp.includes(k), k);
  assert.ok(!read('extensions/lbc-browser/planner.js').includes('catch {}'), 'no silent planner catch');
});
