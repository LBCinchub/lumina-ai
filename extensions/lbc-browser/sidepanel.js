import { planTask } from './planner.js';
const chat = document.getElementById('chat'), taskEl = document.getElementById('task');
const add = (text, cls='') => { const d=document.createElement('div'); d.className='msg '+cls; d.textContent=text; chat.appendChild(d); chat.scrollTop=chat.scrollHeight; return d; };
const send = (action,payload={}) => chrome.runtime.sendMessage({action,payload});
async function currentPage(){ try{ const r=await send('readPage'); return r?.page||null; }catch{ return null; } }
document.getElementById('run').onclick = async () => {
  const text = taskEl.value.trim(); if(!text) return; taskEl.value='';
  add(text,'me'); const thinking=add('Thinking…');
  const page = /this page|here|summar/i.test(text) ? await currentPage() : null;
  const plan = await planTask(text, page);
  thinking.textContent = plan.reply || ('Plan: ' + (plan.steps.map(s=>s.label).join(' → ') || 'chat'));
  if(!plan.steps.length) return;
  const r = await send('runTask',{text,steps:plan.steps});
  add((r?.log||[]).map(l=>`${l.status}: ${l.message}`).join('\n') || JSON.stringify(r),'log');
  if(r?.result?.text) add(r.result.title+'\n'+r.result.text.slice(0,2000));
};
document.getElementById('stop').onclick = async () => add(JSON.stringify(await send('stopTask')),'log');
document.getElementById('read').onclick = async () => { const p=await currentPage(); add(p? p.title+'\n'+p.url+'\n\n'+p.text.slice(0,2000):'Grant page access first.'); };
document.getElementById('open').onclick = () => send('openTab',{url:'https://lbchub.site'});
document.getElementById('grant').onclick = async () => {
  const ok = await chrome.permissions.request({origins:['https://*/*','http://*/*']});
  add(ok?'Page access granted ✓':'Not granted — I can still open/search tabs.');
};
document.getElementById('voice').onclick = () => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if(!SR) return add('Voice not supported in this Chrome — type instead.');
  const rec = new SR(); rec.lang='en-CA'; rec.interimResults=false;
  rec.onresult = e => { taskEl.value = e.results[0][0].transcript; document.getElementById('run').click(); };
  rec.onerror = () => add('Mic blocked — allow microphone for LBC Ultra.');
  rec.start(); add('Listening… speak now 🎤');
};
taskEl.addEventListener('keydown',e=>{ if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();document.getElementById('run').click();} });
