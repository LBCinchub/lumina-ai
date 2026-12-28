import test from 'node:test'; import assert from 'node:assert';
import { parseBrowserIntent, DEFAULT_BROWSER_URL } from '../src/lib/webBrowser.js';
test('open your browser defaults to lbchub.site',()=>{
  for (const s of ['open ur browser','open open ur browser','I want u to open your browser','please open the browser','open browser'])
    assert.equal(parseBrowserIntent(s)?.url, DEFAULT_BROWSER_URL, s);
});
test('open browser with target / open URL',()=>{
  assert.equal(parseBrowserIntent('open your browser and go to hajwheels.com').url,'https://hajwheels.com');
  assert.equal(parseBrowserIntent('open hajwheels.com').url,'https://hajwheels.com');
  assert.equal(parseBrowserIntent('go to https://lbc-hub.com/pricing').url,'https://lbc-hub.com/pricing');
});
test('search web intent',()=>{
  const r=parseBrowserIntent('search the web for tire prices Ottawa');
  assert.match(r.url,/duckduckgo\.com\/html\/\?q=tire%20prices%20Ottawa/);
  assert.match(parseBrowserIntent('look up lbc auto reviews online').url,/duckduckgo\.com\/html/);
});
test('non-browser chat untouched + approval flag',()=>{
  assert.equal(parseBrowserIntent('open settings'),null);
  assert.equal(parseBrowserIntent('search my notes for tires'),null);
  assert.equal(parseBrowserIntent('hello, how are you'),null);
  assert.equal(parseBrowserIntent('open browser and buy tires').approval,true);
});
