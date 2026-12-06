/* FinQuery / Insider × Technical Confluence.
 * Informational, rule-based confirmations; never a trading order or a probability.
 * Only reads the already-aligned FinMarketData strategy bundle.
 */
(function(root){
'use strict';
const ZONE='Asia/Ho_Chi_Minh',VERSION='FQ-INSIDER-CONFLUENCE-1';
const GROUPS=[
  {id:'trend',label:'Xu hướng MA20/MA50'},
  {id:'momentum',label:'MACD và RSI'},
  {id:'flow',label:'Khối lượng và dòng tiền'},
  {id:'confirmation',label:'Supertrend và ADX'}
];
function number(x){return typeof x==='number'&&Number.isFinite(x);}
function local(t){
 const when=new Date(t);
 if(!Number.isFinite(when.getTime()))return null;
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{
  timeZone:ZONE,year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',hourCycle:'h23'
 }).formatToParts(when).map(p=>[p.type,p.value]));
 return {day:parts.year+'-'+parts.month+'-'+parts.day,
  minutes:Number(parts.hour)%24*60+Number(parts.minute)};
}
function expectedSession(now){
 const d=local(now);if(!d)return null;
 const date=new Date(d.day+'T12:00:00Z');
 // Conservative weekday calendar; official exchange holidays can only suppress
 // signals, never fabricate freshness. Match a certified session when available.
 if(date.getUTCDay()===0||date.getUTCDay()===6||d.minutes<540){
  do{date.setUTCDate(date.getUTCDate()-1);}while([0,6].includes(date.getUTCDay()));
 }
 return date.toISOString().slice(0,10);
}
function freshness(row,snapshot,now){
 const when=Date.parse(row?.sourceTime||'');
 const source=Date.parse(snapshot?.sourceTime||'');
 const localNow=local(now),expected=expectedSession(now);
 if(!row||!row.current||snapshot?.status!=='ok'||!expected||
    !Number.isFinite(when)||when>now+300000||
    !Number.isFinite(source)||source>now+300000||
    Math.abs(source-when)>15*60000||
    local(when)?.day!==expected||String(row.barDate||'')!==expected)
   return{ok:false,expected,sourceDay:local(when)?.day||null,reason:'stale'};
 // During an active session, a same-day snapshot can still be hours behind.
 const minutes=localNow?.minutes??0;
 const live=(minutes>=540&&minutes<690)||(minutes>=780&&minutes<885);
 if(live&&now-when>75*60000)return{ok:false,expected,sourceDay:local(when)?.day,reason:'lagged'};
 return{ok:true,expected,sourceDay:expected};
}
function checks(row){
 const c=row?.current||{},p=row?.previous||{};
 const valid=x=>number(x);
 const trend=[c.price,c.sma20,c.sma50].every(valid);
 const momentum=[c.macd,c.macdSignal,c.macdHistogram,c.rsi14,p.macdHistogram,p.rsi14].every(valid);
 const flow=[c.volumeRatio20,c.cmf20,c.obvSlope5].every(valid);
 const confirmation=[c.supertrendDir,c.supertrend,c.adx14,c.price].every(valid);
 const buy=[
  trend?(c.price>c.sma20&&c.sma20>c.sma50):null,
  momentum?(c.macd>c.macdSignal&&c.macdHistogram>0&&
    c.macdHistogram>=p.macdHistogram&&c.rsi14>=50&&c.rsi14<=70&&c.rsi14>=p.rsi14):null,
  flow?(c.volumeRatio20>=1.5&&c.cmf20>0&&c.obvSlope5>0):null,
  confirmation?(c.supertrendDir===1&&c.price>c.supertrend&&c.adx14>=20):null
 ];
 const sell=[
  trend?(c.price<c.sma20&&c.sma20<c.sma50):null,
  momentum?(c.macd<c.macdSignal&&c.macdHistogram<0&&
    c.macdHistogram<=p.macdHistogram&&c.rsi14<=50&&c.rsi14>=30&&c.rsi14<=p.rsi14):null,
  flow?(c.volumeRatio20>=1.5&&c.cmf20<0&&c.obvSlope5<0):null,
  confirmation?(c.supertrendDir===-1&&c.price<c.supertrend&&c.adx14>=20):null
 ];
 return{buy,sell,complete:buy.every(x=>x!==null)&&sell.every(x=>x!==null)};
}
function executed(events,symbol,now,days=30){
 const cutoff=now-days*86400000;
 return(events||[]).filter(e=>{
  const ts=Date.parse(e?.executedAt||e?.disclosedAt||'');
  const announced=Date.parse(e?.disclosedAt||'');
  return e?.symbol===symbol&&['executed_buy','executed_sell'].includes(e?.type)&&
   Number.isSafeInteger(e?.quantity)&&e.quantity>0&&
   typeof e?.sourceUrl==='string'&&e.sourceUrl.startsWith('https://')&&
   Number.isFinite(ts)&&ts>=cutoff&&ts<=now+300000&&
   Number.isFinite(announced)&&announced>=cutoff&&announced<=now+300000;
 });
}
function analyze({symbol,events=[],snapshot=null,now=Date.now()}={}){
 const ticker=String(symbol||'').trim().toUpperCase();
 const empty={version:VERSION,symbol:ticker,status:'waiting',tone:'neutral',label:'Chờ đồng bộ chỉ báo',
   groups:[],score:null,total:GROUPS.length,sourceDay:null,expectedDay:expectedSession(now),
   eventEvidence:null};
 if(!/^[A-Z]{3}$/.test(ticker)||!snapshot?.symbols?.[ticker])return empty;
 const row=snapshot.symbols[ticker],f=freshness(row,snapshot,now);
 if(!f.ok)return{...empty,status:'stale',sourceDay:f.sourceDay,expectedDay:f.expected,
  label:'Chỉ báo chưa cập nhật tới phiên gần nhất'};
 const c=checks(row);
 if(!c.complete)return{...empty,status:'incomplete',sourceDay:f.sourceDay,expectedDay:f.expected,
  label:'Chưa đủ chỉ báo để đánh giá'};
 const buys=c.buy.filter(Boolean).length,sells=c.sell.filter(Boolean).length;
 const direction=buys>sells?'buy':sells>buys?'sell':'neutral';
 const score=direction==='buy'?buys:direction==='sell'?sells:0;
 const recent=executed(events,ticker,now);
 const aligned=recent.filter(e=>e.type===(direction==='buy'?'executed_buy':'executed_sell'));
 const contrary=recent.filter(e=>e.type===(direction==='buy'?'executed_sell':'executed_buy'));
 const strong=score===4&&aligned.length>0&&contrary.length===0;
 const status=strong?'strong':score>=3?'watch':'neutral';
 const tone=score<3?'neutral':direction==='buy'?(strong?'strong-positive':'positive'):
  direction==='sell'?(strong?'strong-negative':'negative'):'neutral';
 const label=strong?(direction==='buy'?'Hội tụ mua rất mạnh':'Cảnh báo bán rất mạnh'):
  score>=3?(direction==='buy'?'Nghiêng mua theo kỹ thuật':'Nghiêng bán theo kỹ thuật'):
   'Chưa có tín hiệu hội tụ rõ ràng';
 const groupValues=direction==='buy'?c.buy:direction==='sell'?c.sell:[false,false,false,false];
 return{version:VERSION,symbol:ticker,status,tone,label,
  direction,score,total:GROUPS.length,
  groups:GROUPS.map((g,i)=>({...g,passed:groupValues[i]})),
  sourceDay:f.sourceDay,expectedDay:f.expected,
  eventEvidence:aligned[0]||null,
  eventVerified:recent.length>0,conflictingEvents:contrary.length>0};
}
const api={version:VERSION,analyze,expectedSession,checks,executed};
root.FinOwnershipConvergence=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
