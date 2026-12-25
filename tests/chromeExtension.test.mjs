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
  // v2.2.0: one global side panel that stays on any tab, duplicate popup
  // removed, live current tab, always-visible Stop, approval before
  // submit/post/login/purchase/send, no typing into secret fields.
  const m2 = JSON.parse(read('extensions/lbc-browser/manifest.json'));
  assert.equal(m2.version, '2.6.0');
  assert.equal(m2.action.default_popup, undefined, 'no duplicate popup UI');
  assert.equal(m2.side_panel.default_path, 'sidepanel.html');
  for (const f of ['popup.html', 'popup.js'])
    assert.equal(fs.existsSync(new URL('../extensions/lbc-browser/' + f, import.meta.url)), false, f + ' removed');
  assert.ok(read('extensions/lbc-browser/content.js').includes("VERSION = '2.6.0'"));
  assert.ok(bg.includes("VERSION = '2.6.0'"));
  for (const k of ['setPanelBehavior', 'openPanelOnActionClick: true', "setOptions({ path: 'sidepanel.html', enabled: true })",
                   'fromPanel', 'ALLOWED', 'needsApproval', "el.type === 'password'", "el.type === 'submit'", 'currentTab'])
    assert.ok(bg.includes(k), 'bg ' + k);
  const h = read('extensions/lbc-browser/sidepanel.html');
  // v2.3.0 plain chat: messages + one input + small voice + tab line.
  for (const k of ['ui.css', 'aria-live', 'id="chat"', 'id="task"', 'id="send"', 'id="voice"', 'id="tabLine"'])
    assert.ok(h.includes(k), 'sidepanel.html ' + k);
  for (const gone of ['data-task=', 'Your data:', 'id="log"', 'chip', 'pill', 'Grant page access'])
    assert.ok(!h.includes(gone), 'clutter removed: ' + gone);
  assert.ok(h.includes('id="stop" hidden'), 'Stop only while running');
  const sp = read('extensions/lbc-browser/sidepanel.js');
  for (const k of ['addActions', 'pendingCompose', 'draftPost', 'stopBtn.hidden', 'refreshTabLine',
                   'chrome.tabs.onActivated', 'Allow microphone', 'Open lbchub.site to sign in'])
    assert.ok(sp.includes(k), 'sidepanel.js ' + k);
  assert.ok(!read('extensions/lbc-browser/planner.js').includes('catch {}'), 'no silent planner catch');
});
test('approval gate: post/submit/send risky, type/fill risky by target', async () => {
  const { parseTask, RISKY } = await import('../extensions/lbc-browser/taskParser.js');
  for (const w of ['submit', 'post', 'publish', 'login', 'purchase', 'send']) assert.ok(RISKY.test(w), w);
  assert.ok(parseTask('click Post')[0].risky);
  assert.ok(parseTask('post this')[0].risky);
  assert.ok(!parseTask('fill send with hello')[0].risky, 'typing is preparation, approval at end');
  assert.ok(!parseTask('type "hello" into search')[0].risky);
});
