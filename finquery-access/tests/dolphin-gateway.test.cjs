'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const vm=require('node:vm');
const gateway=require('../dolphin-gateway.js');
const context={
 scope:'financial-report',contextVersion:'DOLPHIN_V7',symbol:'REE',
 financialDataQuality:{aligned:true,expectedSymbol:'REE',reportSymbol:'REE'},
 marketDataQuality:{aligned:true,usable:false,reason:'Snapshot giá cũ'},
 localFinancialData:{annualSummary:{period:'2025',values:{revenue:10011611.12474},
  change:{revenue:19.42}},quarterSummary:{period:'2026-Q3'}}
};
const body={question:'Phân tích tăng trưởng doanh thu REE năm 2025?',mode:'deep',
 context,history:[],sources:[]};
function input(b=body){return gateway.sanitizedInput(b);}
function mockResult(ok=true,status=200,text='Doanh thu 2025 tăng 19,42%. [BCTC]'){
 return {ok,status,json:async()=>({choices:[{message:{content:text}}]})};
}
function response(){
 let status=0,data;
 return {writeHead(s){status=s;this.headersSent=true;},end(x){data=JSON.parse(x);},
  get status(){return status;},get data(){return data;}};
}
test('backend-only authenticated gate and same-origin controls',async()=>{
 const request={method:'POST',headers:{origin:'https://finquery.info.vn'},body};
 const noSession=response();
 await gateway(request,noSession,null,{originAllowed:()=>true});
 assert.equal(noSession.status,401);
 const unapproved=response();
 await gateway(request,unapproved,{id:'test',status:'pending'},{originAllowed:()=>true});
 assert.equal(unapproved.status,401);
 const wrongOrigin=response();
 await gateway(request,wrongOrigin,{id:'test',status:'active'},{originAllowed:()=>false});
 assert.equal(wrongOrigin.status,403);
 if(!process.env.VERCEL_OIDC_TOKEN&&!process.env.AI_GATEWAY_API_KEY){
  const missingCredits=response();
  await gateway(request,missingCredits,{id:'test',status:'active'},{originAllowed:()=>true});
  assert.equal(missingCredits.status,503);
 }
});
test('valid REE context is scoped, no unrelated company or oversized prompt',()=>{
 const i=input();assert.equal(i.symbol,'REE');assert.equal(i.mode,'deep');
 assert.match(i.serialized,/"marketDataQuality"/);
 assert.throws(()=>input({...body,context:{...context,symbol:'FPT'}}),/SYMBOL_MISMATCH/);
 assert.throws(()=>input({...body,context:{...context,scope:'other'}}),/INVALID_REQUEST/);
 assert.throws(()=>input({...body,context:{...context,extra:'a'.repeat(90000)}}),/CONTEXT_TOO_LARGE/);
 assert.throws(()=>input({...body,question:'b'.repeat(1801)}),/INVALID_REQUEST/);
});
test('one primary inference includes audit trail but never fabricates web source reads',async()=>{
 let calls=0;
 const res=await gateway.infer(input(),'qa-fake-token',async(url,opts)=>{
  calls++;assert.equal(url,'https://ai-gateway.vercel.sh/v1/chat/completions');
  assert.match(opts.headers.Authorization,/Bearer qa-fake-token/);
  const payload=JSON.parse(opts.body);
  assert.equal(payload.model,'google/gemini-4-hydrogen');
  assert.match(payload.messages[0].content,/không tự tính lại/i);
  assert.match(payload.messages.at(-1).content,/2025/);
  return mockResult();
 });
 assert.equal(calls,1);
 assert.equal(res.model,'google/gemini-4-hydrogen');
 assert.equal(res.failoverUsed,false);
 assert.equal(res.qualityAudit.status,'tagged');
 assert.equal(res.sources.length,0);
});
test('independent provider failover is bounded to two models for server overload',async()=>{
 let attempt=0;const models=[];
 const res=await gateway.infer(input(),'qa-token',async(_,opts)=>{
  const data=JSON.parse(opts.body);models.push(data.model);attempt++;
  return attempt===1?mockResult(false,503):mockResult();
 });
 assert.equal(attempt,2);
 assert.deepEqual(models,['google/gemini-4-hydrogen','anthropic/claude-sonnet-5']);
 assert.equal(res.failoverUsed,true);
});
test('401/402 authentication or credits reject fast without another charged request',async()=>{
 for(const code of [401,402,403]){
  let calls=0;
  await assert.rejects(gateway.infer(input(),'fake',async()=>{
   calls++;return mockResult(false,code);
  }),e=>e.code===(code===402?'AI_CREDITS_REQUIRED':'AI_GATEWAY_AUTH'));
  assert.equal(calls,1);
 }
});
test('fast mode uses lower cost pool and unsupported numbers flag audit',async()=>{
 const x=input({...body,mode:'normal'});
 let name;
 const res=await gateway.infer(x,'fake',async(_,opts)=>{
  name=JSON.parse(opts.body).model;return mockResult(true,200,'Tăng 23,5%.');
 });
 assert.equal(name,'google/gemini-3.8-flash');
 assert.equal(res.qualityAudit.status,'unverified');
 assert.equal(res.qualityAudit.contextAligned,true);
 assert.equal(res.qualityAudit.marketUsable,false);
});
test('Dolphin V7 appears in source HTML and browser routes through protected API',()=>{
 const root=path.resolve(__dirname,'../..');
 const page=fs.readFileSync(path.join(root,'financial-report/frontend/index.html'),'utf8');
 const ui=fs.readFileSync(path.join(root,'financial-report/frontend/research-ai.js'),'utf8');
 const entry=fs.readFileSync(path.join(root,'finquery-access/api/index.js'),'utf8');
 assert.match(page,/finquery-dolphin-version" content="DOLPHIN_V7"/);
 assert.match(ui,/DOLPHIN_SERVER_ENDPOINT='\/api\/ai\/dolphin'/);
 assert.match(ui,/async function callServerLLM\(/);
 assert.match(ui,/compactServerContext\(context\)/);
 assert.match(ui,/FinQuery AI Gateway/);
 assert.match(ui,/Phân tích nội bộ FinQuery · không phải phản hồi AI/);
 assert.match(ui,/dolphin-evidence-tag/);
 assert.match(entry,/route === 'api\/ai\/dolphin'/);
 assert.ok(entry.indexOf("route === 'api/ai/dolphin'")<entry.indexOf("route.startsWith('api/')"));
});

test('Gemini BYOK uses only supported available Flash models and no persistent key',async()=>{
 const secret='AIza'+('q'.repeat(34));
 let count=0;
 const result=await gateway.inferPersonalGemini(input(),secret,async(url,options)=>{
  count++;
  assert.equal(options.headers['x-goog-api-key'],secret);
  if(url.endsWith('/models?pageSize=100'))return{
   ok:true,json:async()=>({models:[
    {name:'models/gemini-3.7-flash',supportedGenerationMethods:['generateContent']},
    {name:'models/gemini-3.1-flash-lite',supportedGenerationMethods:['generateContent']},
    {name:'models/gemini-2.0-flash-image',supportedGenerationMethods:['generateContent']}
   ]})
  };
  assert.match(url,/models\/gemini-3\.7-flash:generateContent$/);
  assert.equal(JSON.parse(options.body).systemInstruction.parts.length,1);
  return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:'REE năm 2025 doanh thu tăng 19,42%. [BCTC]'}]}}]})};
 });
 assert.equal(count,2);
 assert.equal(result.model,'gemini-3.7-flash');
 assert.equal(result.sourceMode,'FINQUERY_GROUNDED_BYOK_SERVER');
 assert.equal(result.qualityAudit.status,'tagged');
});
test('server probe requires a recognized personal key and never enables unauthenticated use',async()=>{
 const user={id:'probe-user',status:'active',email:'test@example.com'};
 const badKey=response();
 await gateway({method:'POST',headers:{origin:'https://finquery.info.vn'},
  body:{probe:true,geminiApiKey:'wrong'}},badKey,user,{originAllowed:()=>true});
 assert.equal(badKey.status,422);
 assert.equal(badKey.data.error,'GEMINI_KEY_FORMAT_INVALID');
});
test('unpaid Gateway remains disabled until explicit server-side billing flag',()=>{
 const req={headers:{'x-vercel-oidc-token':'qa-fake-token'}};
 const prior=process.env.DOLPHIN_AI_GATEWAY_ENABLED;
 delete process.env.DOLPHIN_AI_GATEWAY_ENABLED;
 assert.equal(gateway.gatewayEnabled(req),false);
 process.env.DOLPHIN_AI_GATEWAY_ENABLED='1';
 assert.equal(gateway.gatewayEnabled(req),true);
 if(prior===undefined)delete process.env.DOLPHIN_AI_GATEWAY_ENABLED;
 else process.env.DOLPHIN_AI_GATEWAY_ENABLED=prior;
});

test('no model credentials in production status yields honest setup state',async()=>{
 const saved=process.env.DOLPHIN_GEMINI_API_KEY;
 const savedFlag=process.env.DOLPHIN_AI_GATEWAY_ENABLED;
 try{
  delete process.env.DOLPHIN_GEMINI_API_KEY;
  delete process.env.DOLPHIN_AI_GATEWAY_ENABLED;
  const res=response();
  await gateway({method:'GET',headers:{}},res,{id:'u1',status:'active'},{
   originAllowed:()=>true
  });
  assert.equal(res.status,200);
  assert.equal(res.data.version,'DOLPHIN_V7');
  assert.equal(res.data.configured,false);
  assert.equal(res.data.requiresPersonalKey,true);
  assert.equal(res.data.connectionVerified,false);
 }finally{
  if(saved===undefined)delete process.env.DOLPHIN_GEMINI_API_KEY;
  else process.env.DOLPHIN_GEMINI_API_KEY=saved;
  if(savedFlag===undefined)delete process.env.DOLPHIN_AI_GATEWAY_ENABLED;
  else process.env.DOLPHIN_AI_GATEWAY_ENABLED=savedFlag;
 }
});
test('a managed API key is an opt-in secret that never appears in status',async()=>{
 const saved=process.env.DOLPHIN_GEMINI_API_KEY;
 const savedFlag=process.env.DOLPHIN_AI_GATEWAY_ENABLED;
 const secret='AIza'+('z'.repeat(34));
 try{
  process.env.DOLPHIN_GEMINI_API_KEY=secret;
  delete process.env.DOLPHIN_AI_GATEWAY_ENABLED;
  const res=response();
  await gateway({method:'GET',headers:{}},res,{id:'u1',status:'active'},{originAllowed:()=>true});
  assert.equal(res.data.configured,true);
  assert.equal(res.data.managedKeyConfigured,true);
  assert.equal(res.data.requiresPersonalKey,false);
  assert.doesNotMatch(JSON.stringify(res.data),/AIzazzz/);
 }finally{
  if(saved===undefined)delete process.env.DOLPHIN_GEMINI_API_KEY;
  else process.env.DOLPHIN_GEMINI_API_KEY=saved;
  if(savedFlag===undefined)delete process.env.DOLPHIN_AI_GATEWAY_ENABLED;
  else process.env.DOLPHIN_AI_GATEWAY_ENABLED=savedFlag;
 }
});
test('server probe requires an actual generateContent response, not just a model list',async()=>{
 const valid='AIza'+('t'.repeat(34));
 const models=['gemini-3.7-flash','gemini-3.1-flash-lite'];
 let calls=0;
 const verified=await gateway.verifyGeminiGeneration(valid,models,async(url,opt)=>{
  calls++;
  assert.match(url,/\/gemini-3\.1-flash-lite:generateContent$/);
  assert.equal(opt.headers['x-goog-api-key'],valid);
  const req=JSON.parse(opt.body);
  assert.match(req.contents[0].parts[0].text,/Reply with exactly OK/);
  return {ok:true,json:async()=>({
   candidates:[{content:{parts:[{text:'OK'}]}}]
  })};
 });
 assert.equal(verified,'gemini-3.1-flash-lite');
 assert.equal(calls,1);
 await assert.rejects(gateway.verifyGeminiGeneration(valid,models,async()=>({
  ok:true,json:async()=>({candidates:[{content:{parts:[]}}]})
 })),/GEMINI_PROVIDER_UNAVAILABLE/);
});
test('Dolphin UI exposes reconnect after invalid browser session key',()=>{
 const root=path.resolve(__dirname,'../..');
 const src=fs.readFileSync(path.join(root,'financial-report/frontend/research-ai.js'),'utf8');
 const css=fs.readFileSync(path.join(root,'financial-report/frontend/style.css'),'utf8');
 assert.match(src,/function looksLikeGeminiKey\(/);
 assert.match(src,/state\.lastGeminiError='GEMINI_KEY_FORMAT_INVALID'/);
 assert.match(src,/sessionStorage\.removeItem\(GEMINI_SESSION_KEY\)/);
 assert.match(src,/if\(form\)form\.hidden=server\|\|ready;/);
 assert.match(src,/if\(guide\)guide\.hidden=server\|\|ready;/);
 assert.match(src,/result\.generationVerified!==true/);
 assert.match(src,/rememberSession\(secret\);state\.model=model;state\.geminiReady=true/);
 assert.match(src,/Gemini đã trả lời thử thành công/);
 assert.doesNotMatch(src,/renderGeminiStatus\('Không thể generateContent · '/);
 assert.match(css,/\.dolphin-key-form\[hidden\],\.dolphin-disconnect\[hidden\]\{display:none!important\}/);
});

test('browser status runtime resets stale key and shows input after rejection',()=>{
 const root=path.resolve(__dirname,'../..');
 const source=fs.readFileSync(path.join(root,'financial-report/frontend/research-ai.js'),'utf8');
 const pick=(start,end)=>{
  const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
  assert.ok(a>=0&&b>a,'missing '+start);
  return source.slice(a,b);
 };
 const code=pick('function looksLikeGeminiKey(', 'function rememberSession(')+'\n'+
  pick('function renderGeminiStatus(', 'async function probeServerGemini(');
 const elems=new Map();
 for(const name of ['dolphin-gemini-connect','dolphin-gemini-status',
  'dolphin-gemini-form','dolphin-gemini-guide','dolphin-gemini-disconnect',
  'dolphin-gemini-note']){
  elems.set(name,{hidden:true,textContent:'',classList:{toggle(){}}});
 }
 const storage=new Map([['key','not-a-gemini-key']]);
 const state={
  directKey:'',geminiReady:false,lastGeminiError:'',
  serverReady:false,serverByok:true,serverError:'',mode:'normal',model:''
 };
 const ctx=vm.createContext({
  state,GEMINI_SESSION_KEY:'key',
  sessionStorage:{
   getItem:k=>storage.get(k)||null,
   removeItem:k=>storage.delete(k)
  },
  $:id=>elems.get(id)||null,
  document:{querySelectorAll:()=>[]},
  modeLabel:()=> 'Nhanh'
 });
 vm.runInContext(code,ctx,{timeout:1500});
 vm.runInContext('renderGeminiStatus()',ctx);
 assert.equal(storage.has('key'),false);
 assert.equal(state.directKey,'');
 assert.equal(elems.get('dolphin-gemini-form').hidden,false);
 assert.equal(elems.get('dolphin-gemini-guide').hidden,false);
 assert.match(elems.get('dolphin-gemini-status').textContent,/Khóa chưa đúng định dạng/);
 state.directKey='AIza'+('k'.repeat(34));state.geminiReady=true;state.lastGeminiError='';
 vm.runInContext('renderGeminiStatus()',ctx);
 assert.equal(elems.get('dolphin-gemini-form').hidden,true);
 state.geminiReady=false;state.lastGeminiError='GEMINI_KEY_UNAVAILABLE';
 vm.runInContext('renderGeminiStatus()',ctx);
 assert.equal(elems.get('dolphin-gemini-form').hidden,false);
 assert.match(elems.get('dolphin-gemini-status').textContent,/Khóa Gemini bị từ chối/);
});
