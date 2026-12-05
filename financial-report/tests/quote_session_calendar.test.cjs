const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const market=fs.readFileSync(path.join(__dirname,'../frontend/market.js'),'utf8');
const begin=market.indexOf('function vnClock(');
const end=market.indexOf('function quoteTime(',begin);
assert.ok(begin>=0&&end>begin,'quote clock and freshness functions present');
const policy=market.slice(begin,end);

function at(timestamp){
 const now=Date.parse(timestamp);
 class TestDate extends Date {
   constructor(...args){if(args.length)super(...args);else super(now);}
   static now(){return now;}
 }
 const context=vm.createContext({
   Date:TestDate, Intl, Number, String, Object,
   futureTimestamp:stamp=>Number.isFinite(Date.parse(stamp||''))&&Date.parse(stamp)>now+300000
 });
 vm.runInContext(policy,context,{timeout:1500});
 return {
   stale:(sourceTime,status='ok')=>context.quoteStale({sourceTime,status}),
   expected:()=>context.expectedQuoteSession()
 };
}

test('Sunday Dec 6 must accept the completed Friday Dec 4 close',()=>{
 const t=at('2026-12-06T05:10:00+07:00');
 assert.equal(t.expected(),'2026-12-04');
 assert.equal(t.stale('2026-12-04T14:45:00+07:00'),false);
 assert.equal(t.stale('2026-12-02T11:29:00+07:00'),true);
});

test('Monday preopen retains Friday; active session requires Monday',()=>{
 const pre=at('2026-12-07T08:50:00+07:00');
 assert.equal(pre.expected(),'2026-12-04');
 assert.equal(pre.stale('2026-12-04T14:45:00+07:00'),false);
 const live=at('2026-12-07T09:35:00+07:00');
 assert.equal(live.expected(),'2026-12-07');
 assert.equal(live.stale('2026-12-04T14:45:00+07:00'),true);
 assert.equal(live.stale('2026-12-07T09:28:00+07:00'),false);
 assert.equal(live.stale('2026-12-07T09:00:00+07:00'),true);
});

test('Missing or retained quote never silently looks fresh',()=>{
 const sunday=at('2026-12-06T05:10:00+07:00');
 assert.equal(sunday.stale(null),true);
 assert.equal(sunday.stale('2026-12-04T14:45:00+07:00','retained'),true);
 assert.equal(sunday.stale('2040-01-01T00:00:00+07:00'),true);
});
