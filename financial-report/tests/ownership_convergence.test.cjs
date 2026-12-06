'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ROOT=path.resolve(__dirname,'..');
const C=require('../frontend/ownership-convergence.js');
const now=Date.parse('2026-12-06T22:55:00+07:00');
const date='2026-12-04';
function row(overrides={}){
 return {
  symbol:'FPT',barDate:date,sourceTime:'2026-12-04T14:45:00+07:00',
  current:{
   price:110,sma20:100,sma50:90,macd:2,macdSignal:1,macdHistogram:1,
   rsi14:60,volumeRatio20:1.7,cmf20:.22,obvSlope5:160000,
   supertrendDir:1,supertrend:98,adx14:28,
   ...(overrides.current||{})
  },
  previous:{macdHistogram:.5,rsi14:57,...(overrides.previous||{})},
  ...Object.fromEntries(Object.entries(overrides).filter(([key])=>!['current','previous'].includes(key)))
 };
}
function snapshot(r=row(),overrides={}){
 return {status:'ok',sourceTime:'2026-12-04T14:45:00+07:00',
  symbols:{FPT:r},...overrides};
}
const event=(type='executed_buy',disclosedAt='2026-12-02T12:00:00+07:00')=>({
 symbol:'FPT',person:'Verified Person',role:'Người nội bộ',type,disclosedAt,
 quantity:12300,sourceUrl:'https://iq.vietcap.com.vn/api/iq-insight-service/v1/events?ticker=FPT'
});
function calc(opts={}){return C.analyze({symbol:'FPT',events:[event()],snapshot:snapshot(),now,...opts});}

test('four independent valid groups and a recent executed buy enable highlighted buy convergence',()=>{
 const x=calc();
 assert.equal(x.status,'strong');assert.equal(x.tone,'strong-positive');
 assert.equal(x.direction,'buy');assert.equal(x.score,4);
 assert.equal(x.groups.filter(g=>g.passed).length,4);
 assert.equal(x.eventEvidence.type,'executed_buy');
 assert.equal(x.sourceDay,'2026-12-04');
});

test('registered buy and historical post-event returns never become executed buy evidence',()=>{
 const x=calc({events:[{...event('registered_buy'),reaction:{
  returnPct:{'1':10,'3':15,'5':21,'10':33},signal:'TANG_KEM_THANH_KHOAN'
 }}]});
 assert.notEqual(x.status,'strong');assert.equal(x.eventEvidence,null);
 assert.equal(x.direction,'buy');assert.equal(x.score,4);
 const reported=calc({events:[event('reported_result')]});
 assert.notEqual(reported.status,'strong');
});
test('stale December 2 technical snapshot never emits buy/sell on Sunday Dec 6',()=>{
 const old=row({barDate:'2026-12-02',sourceTime:'2026-12-02T11:29:00+07:00'});
 const x=calc({snapshot:snapshot(old,{sourceTime:old.sourceTime})});
 assert.equal(x.status,'stale');assert.equal(x.tone,'neutral');
 assert.equal(x.score,null);assert.equal(x.expectedDay,'2026-12-04');
});
test('cross-bundle mismatch and future data cannot glow',()=>{
 assert.equal(calc({snapshot:snapshot(row(),{sourceTime:'2026-12-02T11:29:00+07:00'})}).status,'stale');
 assert.equal(calc({snapshot:snapshot(row({sourceTime:'2040-01-01T00:00:00+07:00'}))}).status,'stale');
});
test('event date must be fresh and explicitly executed to strengthen signal',()=>{
 const x=calc({events:[event('executed_buy','2026-06-29T12:00:00+07:00')]});
 assert.notEqual(x.status,'strong');
 const contradictory=calc({events:[event('executed_buy'),event('executed_sell')]});
 assert.notEqual(contradictory.status,'strong');
 assert.equal(contradictory.conflictingEvents,true);
});
test('missing a required indicator fails closed instead of treating it as zero',()=>{
 const r=row({current:{cmf20:null}});
 const x=calc({snapshot:snapshot(r)});
 assert.equal(x.status,'incomplete');assert.equal(x.score,null);
});
test('four bear groups plus verified executed sell produce warning, not green glow',()=>{
 const r=row({current:{
  price:78,sma20:90,sma50:100,macd:-2,macdSignal:-1,macdHistogram:-1,
  rsi14:40,volumeRatio20:1.9,cmf20:-.24,obvSlope5:-12300,
  supertrendDir:-1,supertrend:94,adx14:26
 },previous:{macdHistogram:-.5,rsi14:44}});
 const x=calc({snapshot:snapshot(r),events:[event('executed_sell')]});
 assert.equal(x.status,'strong');assert.equal(x.tone,'strong-negative');
 assert.equal(x.direction,'sell');assert.equal(x.score,4);
});
test('unconfirmed flow or momentum blocks extreme glow',()=>{
 const noVolume=row({current:{volumeRatio20:1.0}});
 const x=calc({snapshot:snapshot(noVolume)});
 assert.equal(x.status,'watch');assert.equal(x.score,3);
 assert.equal(x.tone,'positive');
});
test('weekend and Monday preopen expect Friday; weekday regular session expects today',()=>{
 assert.equal(C.expectedSession(Date.parse('2026-12-06T12:00:00+07:00')),'2026-12-04');
 assert.equal(C.expectedSession(Date.parse('2026-12-07T08:30:00+07:00')),'2026-12-04');
 assert.equal(C.expectedSession(Date.parse('2026-12-07T10:30:00+07:00')),'2026-12-07');
});
test('convergence module is loaded before disclosure UI in all frontend release paths',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../frontend/index.html'),'utf8');
 const build=fs.readFileSync(path.join(__dirname,'../scripts/build_cdn.py'),'utf8');
 const ui=fs.readFileSync(path.join(__dirname,'../frontend/ownership-intelligence.js'),'utf8');
 assert.ok(html.indexOf('src="ownership-convergence.js"')<html.indexOf('src="ownership-intelligence.js"'));
 assert.ok(build.indexOf("(front / 'ownership-convergence.js').read_text()")<
  build.indexOf("(front / 'ownership-intelligence.js').read_text()"));
 assert.match(ui,/confluenceSummary\(symbol,events\)/);
 assert.match(ui,/finquery:market-bundle/);
});

test('real ownership UI emits glowing banner only for confirmed current alignment',()=>{
 const vm=require('node:vm');
 const ownerSource=fs.readFileSync(path.join(ROOT,'frontend/ownership-intelligence.js'),'utf8');
 function renderDisclosure(sourceRows,reportedEvents){
  class Clock extends Date{
   constructor(...args){if(args.length)super(...args);else super(now);}
   static now(){return now;}
  }
  const host={innerHTML:''},ticker={value:'FPT',addEventListener(){}};
  const document={
   getElementById:id=>id==='market-ownership-content'?host:id==='ticker'?ticker:null,
   addEventListener(){}
  };
  const window={FinOwnershipConvergence:C,
   FinMarketData:{currentBundle:()=>({strategy:sourceRows})},
   addEventListener(){}
  };
  const ctx=vm.createContext({window,document,Date:Clock,Math,Object,Intl,URL,
   AbortSignal,console,fetch:async()=>({ok:false,status:503}),
   setTimeout,clearTimeout});
  vm.runInContext(ownerSource,ctx,{timeout:1500});
  window.FinOwnership.setData({schemaVersion:1,checkedAt:'2026-12-06T09:00:00+07:00',
   events:reportedEvents});
  return host.innerHTML;
 }
 const fresh=renderDisclosure(snapshot(),[event('executed_buy')]);
 assert.match(fresh,/owner-confluence-highlight/);
 assert.match(fresh,/Hội tụ mua rất mạnh/);
 assert.match(fresh,/4\/4 nhóm/);
 const registered=renderDisclosure(snapshot(),[event('registered_buy')]);
 assert.doesNotMatch(registered,/owner-confluence-highlight/);
 assert.match(registered,/Chưa có giao dịch nội bộ đã thực hiện/);
 const old=row({barDate:'2026-12-02',sourceTime:'2026-12-02T11:29:00+07:00'});
 const stale=renderDisclosure(snapshot(old,{sourceTime:old.sourceTime}),[event('executed_buy')]);
 assert.doesNotMatch(stale,/owner-confluence-highlight/);
 assert.match(stale,/Không phát tín hiệu mua\/bán/);
});
test('glow respects reduced-motion and mobile signal card fits without extra table columns',()=>{
 const css=fs.readFileSync(path.join(ROOT,'frontend/market.css'),'utf8');
 assert.match(css,/\.owner-confluence-strong-positive/);
 assert.match(css,/\.owner-confluence-strong-negative/);
 assert.match(css,/@media\(prefers-reduced-motion:no-preference\)/);
 assert.match(css,/@media\(max-width:640px\)/);
 const ui=fs.readFileSync(path.join(ROOT,'frontend/ownership-intelligence.js'),'utf8');
 assert.ok(ui.indexOf("host.innerHTML=head+summary+counts+table+confluenceSummary")>=0);
});
