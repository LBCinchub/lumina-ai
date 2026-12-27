import test from 'node:test'; import assert from 'node:assert';
import { invokeOpenAiAgent, extractAgentText, agentInput, DEFAULT_OPENAI_AGENT_ID } from '../base44/shared/openAiAgent.ts';
test('session create poll final answer, beta header, env id', async () => {
  const calls=[];
  const fetchFn=async(url,opts={})=>{calls.push([url,opts]);
    if(opts.method==='POST') return {ok:true,status:201,json:async()=>({id:'sess_1',status:'in_progress'})};
    if(url.endsWith('/items?limit=500')) return {ok:true,status:200,json:async()=>({data:[{type:'message',role:'assistant',phase:'final_answer',content:[{type:'output_text',text:'Hello from 6.3'}]}]})};
    return {ok:true,status:200,json:async()=>({id:'sess_1',status:'idle'})};};
  const out=await invokeOpenAiAgent('hi',{fetchFn,config:{key:'test-key',agentId:'agent_x'},sleep:async()=>{}});
  assert.equal(out,'Hello from 6.3');
  assert.equal(calls[0][1].headers['OpenAI-Beta'],'agents=v1');
  assert.deepEqual(JSON.parse(calls[0][1].body),{agent_id:'agent_x',input:'hi'});
});
test('no key throws for LBC fallback; default id is LBC Ultra', async()=>{
  assert.equal(DEFAULT_OPENAI_AGENT_ID,'agent_6b3054aefc7c81918c9342859091122b');
  await assert.rejects(()=>invokeOpenAiAgent('hi',{config:{key:'',agentId:'a'}}),/OPENAI_API_KEY/);
});
test('image input and extract fallback',()=>{
  assert.equal(agentInput('q',['data:image/jpeg;base64,x'])[0].content[0].type,'input_image');
  assert.equal(extractAgentText([{type:'message',role:'assistant',content:[{type:'output_text',text:'ok'}]}]),'ok');
});
test('failed session throws', async()=>{
  const fetchFn=async(url,opts={})=> opts.method==='POST'?{ok:true,status:201,json:async()=>({id:'s'})}:url.includes('/items')?{ok:true,status:200,json:async()=>({data:[]})}:{ok:true,status:200,json:async()=>({status:'failed'})};
  await assert.rejects(()=>invokeOpenAiAgent('hi',{fetchFn,config:{key:'k',agentId:'a'},sleep:async()=>{}}),/failed/);
});
