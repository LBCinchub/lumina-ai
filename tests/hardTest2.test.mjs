import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { parseGitHubIntent } from '../src/lib/githubIntent.js';
import { parseSearchIntent } from '../src/lib/webBrowser.js';
import { deriveSearchQuery, sourcesFooter } from '../base44/shared/liveSearch.ts';
import { detectCodeFixIntent } from '../base44/shared/githubCodeFix.ts';
test('github does not hijack search/estimate',()=>{
 assert.equal(parseGitHubIntent('Is GitHub connected? Live search Toronto weather, cite sources'),null);
 assert.equal(parseGitHubIntent('estimate: part/labour, 2.5h at $120/h, part $189.99'),null);
 assert.equal(parseGitHubIntent('what is 189.99/2.5?'),null);
 assert.equal(parseGitHubIntent('check my github').action,'check');
 assert.equal(parseGitHubIntent('fix LBCinchub/lumina-ai on github').repo,'LBCinchub/lumina-ai');
 assert.ok(parseSearchIntent('please live search github status'));
 assert.ok(parseSearchIntent('live search Toronto weather'));
 assert.equal(detectCodeFixIntent('update estimate for customer, part/labour'),null);
 assert.ok(detectCodeFixIntent('fix header in LBCinchub/lumina-ai'));
 assert.ok(parseGitHubIntent('update estimate template in LBCinchub/lumina-ai'));
 assert.ok(detectCodeFixIntent('change customer invoice wording on github'));
 assert.equal(parseSearchIntent('make an estimate for John: part price 189, labour 2h'),null);
 assert.ok(detectCodeFixIntent('fix live search in LBCinchub/lumina-ai'));
 assert.match(sourcesFooter([{title:'A',url:'https://a.example',snippet:''}]),/\]\(<?https?:\/\//);
});
test('citations query clean + footer',()=>{
 assert.equal(deriveSearchQuery('','Live search test: Toronto weather? cite sources'),'Toronto weather?');
 assert.match(sourcesFooter([{title:'A',url:'https://a.example',snippet:''}]),/\[A\]\(<https:\/\/a\.example>\)/);
 const lbc=fs.readFileSync('base44/shared/lbcAi.ts','utf8');
 assert.match(lbc,/sourcesFooter\(citeSources\)/); assert.doesNotMatch(lbc,/integrations\.Core\.InvokeLLM\(/); assert.match(lbc,/lbcApiKey/);
});
test('new chat, builder save, video codes wiring',()=>{
 const c=fs.readFileSync('src/pages/Converse.jsx','utf8');
 assert.match(c,/handleNew[\s\S]{0,600}setMessages\(\[\]\)/); assert.match(c,/lbc-draft:new/);
 const b=fs.readFileSync('src/pages/Build.jsx','utf8');
 assert.match(b,/clean\(projectData\)/); assert.doesNotMatch(b,/ProjectHistory\.create\(\{[^}]*image_url/);
 const v=fs.readFileSync('base44/shared/videoJobs.ts','utf8');
 assert.match(v,/lbc_api_key_missing/); assert.match(v,/fal_not_configured/); assert.match(v,/one of the two keys/);
 assert.doesNotMatch(v,/GenerateVideo\(/);
});

test('changed TS modules compile/import', async()=>{ await import('../base44/shared/lbcAi.ts'); await import('../base44/shared/videoJobs.ts'); await import('../base44/shared/lbcApiKey.ts'); });
test('photo upload + vision wiring',()=>{
 const fs2=fs; const comp=fs2.readFileSync('src/components/chat/Composer.jsx','utf8');
 assert.match(comp,/allSettled/); assert.match(comp,/role="alert"/); assert.match(comp,/onPaste/); assert.match(comp,/onDrop/); assert.match(comp,/10 \* 1024/);
 const lbc=fs2.readFileSync('base44/shared/lbcAi.ts','utf8');
 assert.match(lbc,/media\.base44\.com/); assert.match(lbc,/image_base64/);
});
