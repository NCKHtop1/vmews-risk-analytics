const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.resolve(__dirname,'../frontend/market.js'),'utf8');
const begin=source.indexOf('function vnClock('),end=source.indexOf('function quoteTime(',begin);
assert.ok(begin>=0&&end>begin,'Market quote/session functions are present');
function at(nowIso){
 const current=Date.parse(nowIso);
 class TestDate extends Date{
  constructor(...args){if(args.length)super(...args);else super(current);}
  static now(){return current;}
 }
 const ctx=vm.createContext({Date:TestDate,Intl});
 vm.runInContext(source.slice(begin,end),ctx,{timeout:2000});
 return {fn:ctx.quoteFromVerifiedMinutes,now:current};
}
function bars(day,close){
 const base=Date.parse(day+'T06:35:00Z');
 return Array.from({length:70},(_,i)=>({
  time:new Date(base+i*60000).toISOString(),open:close,high:close,low:close,
  close,volume:1000+i
 }));
}
const fixture={
 symbol:'MBB',status:'ok',unit:'VND',interval:'1m',
 checkedAt:'2026-12-04T14:23:00Z',
 bars:[...bars('2026-12-03',18350),...bars('2026-12-04',18500)]
};
test('Friday verified historical close supersedes Wednesday MBB on Sunday',()=>{
 const {fn,now}=at('2026-12-06T05:00:00+07:00');
 const quote=fn(fixture,'MBB',{sourceTime:'2026-12-02T04:29:56Z'},now);
 assert.ok(quote);
 assert.equal(quote.price,18500);
 assert.equal(quote.reference,18350);
 assert.ok(Math.abs(quote.changePct-0.81743869209809)<0.0001);
 assert.equal(quote.sourceTime,'2026-12-04T07:44:00.000Z');
 assert.equal(quote.sourceMode,'VERIFIED_EOD_MINUTE_ARCHIVE');
});
test('Reject incomplete, wrong session, wrong ticker or future minute data',()=>{
 const {fn,now}=at('2026-12-06T05:00:00+07:00');
 assert.equal(fn({...fixture,symbol:'FPT'},'MBB',{},now),null);
 assert.equal(fn({...fixture,bars:fixture.bars.slice(0,70)},'MBB',{},now),null);
 assert.equal(fn({...fixture,bars:fixture.bars.slice(-50)},'MBB',{},now),null);
 assert.equal(fn({...fixture,bars:bars('2038-01-01',20000)},'MBB',{},now),null);
});
test('A newer verified quote is never replaced by old minute candles',()=>{
 const {fn,now}=at('2026-12-06T05:00:00+07:00');
 assert.equal(fn(fixture,'MBB',{sourceTime:'2026-12-05T07:45:00Z'},now),null);
});
test('Never assert Monday live prices using archived Friday EOD',()=>{
 const {fn,now}=at('2026-12-07T10:00:00+07:00');
 assert.equal(fn(fixture,'MBB',{},now),null);
});
