import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync, existsSync } from 'node:fs';
const read=(p)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('one clean voice plug, old plugs removed',()=>{
  assert.equal(existsSync(new URL('../src/lib/humanVoice.js',import.meta.url)),false);
  for(const p of ['src/hooks/useSpeechOutput.js','src/components/settings/VoiceSection.jsx','src/components/chat/WelcomeMoment.jsx','src/lib/lbcVoice.js']){
    const s=read(p); assert.ok(!s.includes('speechSynthesis'),p); assert.ok(!s.includes('humanVoice'),p);
  }
  const lib=read('src/lib/lbcVoice.js');
  assert.ok(lib.includes("DEFAULT_VOICE = 'nova'")); assert.ok(lib.includes('Women / Feminine')); assert.ok(lib.includes('Men / Masculine'));
  assert.ok(lib.includes("invoke('lbcVoice'"));
  const back=read('base44/functions/lbcVoice/entry.ts');
  assert.ok(back.includes('lbc-ai-api.vercel.app/v1/tts')); assert.ok(back.includes("secrets?.get?.('LBC_API_KEY')"));
  assert.ok(back.includes('Unauthorized')); assert.ok(!back.includes('speechSynthesis'));
});
test('connectors one spot',()=>{
  const s=read('src/pages/Settings.jsx');
  assert.ok(!s.includes('GmailSection')); assert.ok(s.includes('to="/services"'));
});
console.log('lbcVoice ok');
