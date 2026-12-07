const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function scanner(){
 const sandbox={
  console,Date,Intl,
  document:{documentElement:{dataset:{hosting:'vercel'}},getElementById:()=>null,addEventListener(){},hidden:false},
  sessionStorage:{getItem:()=>null,setItem(){}},
  setInterval(){return 1;},setTimeout(){return 1;},clearTimeout(){},
  location:{href:'https://finquery.info.vn/financial-report/',pathname:'/financial-report/'},
  crypto:require('node:crypto').webcrypto,
 };
 sandbox.window=sandbox;
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../frontend/technical-scanner.js'),'utf8'),sandbox);
 const api=sandbox.FinTechnicalScanner;
 assert.ok(api,'Technical scanner is registered');
 api.setMarketSourceTime('2026-12-07T07:45:00.058000+00:00');
 return api._test;
}
test('Technical scanner hides expired EOD matches instead of ranking them',()=>{
 const s=scanner();
 assert.equal(s.signalIsCurrent({barDate:'2026-08-18',cadence:'EOD',priority:100}),false);
 assert.equal(s.signalIsCurrent({barDate:'2026-12-04',cadence:'EOD',priority:55}),true);
 assert.equal(s.signalIsCurrent({barDate:'2026-12-07',cadence:'LIVE_15M'}),true);
 assert.equal(s.signalIsCurrent({barDate:'2026-12-08',cadence:'LIVE_15M'}),false);
 assert.equal(s.signalIsCurrent({barDate:'2026-12-07',signalRecency:'historical'}),false);
 assert.equal(s.signalIsCurrent({barDate:null}),false);
});
test('Source timestamps are interpreted in Asia/Ho_Chi_Minh',()=>{
 const s=scanner();
 assert.equal(s.snapshotDay('2026-12-06T18:00:00Z'),'2026-12-07');
 assert.equal(s.signalIsCurrent({barDate:'2026-12-03',cadence:'EOD'}),false);
});
