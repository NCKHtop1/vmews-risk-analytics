/* Read-only visual summaries of the same normalized statement rows used by Excel. */
(function(root){'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:1});
const precise=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:2});
const label=p=>String(p).includes('-Q')?'Q'+String(p).at(-1)+'/'+String(p).slice(0,4):String(p);
const previous=p=>String(p).includes('-Q')?(Number(String(p).at(-1))===1?`${Number(String(p).slice(0,4))-1}-Q4`:`${String(p).slice(0,4)}-Q${Number(String(p).at(-1))-1}`):String(Number(p)-1);
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const ROW_LABELS={
 total_assets:['tong cong tai san','tong tai san'],
 liabilities:['no phai tra','tong no phai tra'],
 total_liabilities:['no phai tra','tong no phai tra'],
 owners_equity:['von chu so huu','tong von chu so huu'],
 net_sales:['doanh thu thuan'],
 net_interest_income:['thu nhap lai thuan'],
 net_sales_from_insurance_business:['doanh thu bao hiem thuan'],
 net_insurance_operating_revenue:['doanh thu bao hiem thuan'],
 net_revenue_of_insurance_premium:['doanh thu phi bao hiem thuan'],
 total_operating_income:['tong thu nhap hoat dong'],
 net_profit_loss_after_tax:['lai lo thuan sau thue','loi nhuan sau thue','loi nhuan sau thue thu nhap doanh nghiep'],
 profit_after_tax:['lai lo thuan sau thue','loi nhuan sau thue','loi nhuan sau thue thu nhap doanh nghiep'],
 net_cash_inflows_outflows_from_operating_activities:['luu chuyen tien te rong tu cac hoat dong san xuat kinh doanh','luu chuyen tien thuan tu hoat dong kinh doanh'],
 net_cash_from_operating_activities:['luu chuyen tien te rong tu cac hoat dong san xuat kinh doanh','luu chuyen tien thuan tu hoat dong kinh doanh']
};
const definitions=[
 {key:'assets',label:'Tổng tài sản',section:'balance_sheet',ids:['total_assets'],icon:'M3 21h18M5 21V7l7-4 7 4v14M9 10h1m4 0h1m-6 4h1m4 0h1m-6 4h6'},
 {key:'revenue',label:'Doanh thu thuần',section:'income_statement',ids:['net_sales','net_interest_income','net_sales_from_insurance_business','net_insurance_operating_revenue','net_revenue_of_insurance_premium','total_operating_income'],icon:'M4 18V6m0 12h16M7 14l4-4 4 2 5-7m-5 0h5v5'},
 {key:'profit',label:'Lợi nhuận sau thuế',section:'income_statement',ids:['net_profit_loss_after_tax','profit_after_tax'],icon:'M5 20V10h4v10m2 0V4h4v16m2 0v-7h4v7'},
 {key:'cash',label:'Dòng tiền HĐKD',section:'cash_flow',ids:['net_cash_inflows_outflows_from_operating_activities','net_cash_from_operating_activities'],icon:'M4 7h15l-3-3M20 17H5l3 3M4 7v6m16 4v-6'}
];
function selectRow(data,section,ids){const rows=data?.sections.find(s=>s.id===section)?.rows||[];const standard=ids.map(id=>rows.find(r=>r.id===id)).find(Boolean);if(standard)return standard;
 // The independently reviewed MBB annual workbook retains its original row IDs.
 if(data?.symbol==='MBB'&&data.periodType!=='quarter'){
  const aliases={total_assets:'mbb_47',total_liabilities:'mbb_62',owners_equity:'mbb_73',net_interest_income:'mbb_79',net_profit_loss_after_tax:'mbb_98',net_cash_from_operating_activities:'mbb_130'};
  for(const id of ids){const row=rows.find(r=>r.id===aliases[id]);if(row)return{...row,id};}
 }
 const wanted=new Set(ids.flatMap(id=>ROW_LABELS[id]||[]));if(!wanted.size)return undefined;
 const row=rows.find(r=>wanted.has(norm(r.label)));return row?{...row,id:ids[0]}:undefined;
}
function amount(row,p){const v=row?.values[String(p)];if(!Number.isFinite(v))return null;return row.unit==='triệu đồng'?v/1000:row.unit==='tỷ đồng'?v:row.unit==='đồng'?v/1e9:null;}
function availablePeriods(data){
 const source=Array.isArray(data?.periods)&&data.periods.length?data.periods:(data?.sections||[]).flatMap(s=>s.periods||[]);
 return [...new Set(source.map(String))].sort((a,b)=>periodIndex(a)-periodIndex(b));
}
function comparisonPeriods(data,focus,compare){
 const available=availablePeriods(data);let latest=focus!=null&&available.includes(String(focus))?String(focus):available.at(-1)||null;
 let prior=null;if(latest){const direct=previous(latest);prior=available.includes(direct)?direct:available.filter(p=>periodIndex(p)<periodIndex(latest)).at(-1)||null;}
 if(compare!=null&&available.includes(String(compare))&&String(compare)!==latest)prior=String(compare);
 return{available,latest,prior};
}
function model(data,selected,focus=null,compare=null){
 const chosen=comparisonPeriods(data,focus,compare);const latest=chosen.latest,prior=chosen.prior;
 let periods=[...new Set((selected||[]).map(String).filter(p=>chosen.available.includes(p)))].sort((a,b)=>periodIndex(a)-periodIndex(b));
 if(!periods.length)periods=chosen.available.slice(data?.periodType==='quarter'?-4:-6);
 periods.sort((a,b)=>periodIndex(a)-periodIndex(b));
 const metrics=definitions.map(d=>{const row=selectRow(data,d.section,d.ids);let title=d.label;
  if(d.key==='revenue'&&row?.id!=='net_sales')title=({net_interest_income:'Thu nhập lãi thuần',net_sales_from_insurance_business:'Doanh thu bảo hiểm thuần',net_insurance_operating_revenue:'Doanh thu bảo hiểm thuần',net_revenue_of_insurance_premium:'Doanh thu phí bảo hiểm thuần',total_operating_income:'Tổng thu nhập hoạt động'})[row?.id]||d.label;
  const basis=data?.sections.find(s=>s.id===d.section)?.basis;const ytd=data?.periodType==='quarter'&&basis==='year_to_date';if(ytd)title+=' · Lũy kế';
  const value=amount(row,latest),before=ytd?null:amount(row,prior);return{...d,label:title,value,before,delta:before!==null&&before!==0&&value!==null?(value-before)/Math.abs(before)*100:null,prior,series:periods.map(p=>({period:p,value:amount(row,p)}))};
 });
 const assets=amount(selectRow(data,'balance_sheet',['total_assets']),latest),debt=amount(selectRow(data,'balance_sheet',['liabilities','total_liabilities']),latest),equity=amount(selectRow(data,'balance_sheet',['owners_equity']),latest);
 const capital=assets>0&&debt!==null&&equity!==null&&debt>=0&&equity>=0&&Math.abs(debt+equity-assets)<=Math.max(.001,assets*.000001)?{assets,debt,equity,equityPercent:equity/assets*100}:null;
 return{periods,available:chosen.available,latest,compare:prior,metrics,capital};
}
function periodIndex(p){return p.includes('-Q')?Number(p.slice(0,4))*4+Number(p.at(-1)):Number(p)*4;}
function geometry(series,width=560,height=190,padding={left:80,right:30,top:18,bottom:37}){
 const values=series.map(p=>p.value).filter(Number.isFinite),min=Math.min(0,...values),max=Math.max(0,...values);const span=max-min||1;
 const lo=min<0?min-span*.12:0,hi=max>0?max+span*.12:span*.08;const start=series.length?periodIndex(series[0].period):0,end=series.length?periodIndex(series.at(-1).period):1;
 const x=p=>start===end?(padding.left+width-padding.right)/2:padding.left+(periodIndex(p)-start)/(end-start)*(width-padding.left-padding.right);
 const y=v=>padding.top+(hi-v)/(hi-lo)*(height-padding.top-padding.bottom);
 const points=series.map(s=>({...s,x:x(s.period),y:s.value===null?null:y(s.value)}));
 let pen=false,previousPeriod=null;
 // A skipped year or quarter must not look like an uninterrupted observation.
 const path=points.map(p=>{
  if(p.y===null){pen=false;previousPeriod=null;return'';}
  const step=String(p.period).includes('-Q')?1:4;
  const adjacent=previousPeriod!==null&&periodIndex(p.period)-previousPeriod===step;
  const out=(pen&&adjacent?'L':'M')+p.x.toFixed(2)+','+p.y.toFixed(2);
  pen=true;previousPeriod=periodIndex(p.period);return out;
 }).join(' ');
 return{points,path,zero:y(0),lo,hi,y,padding,width,height};
}
function sparkline(series,title='Chỉ tiêu'){
 const g=geometry(series,96,32,{left:4,right:4,top:4,bottom:4});
 const dots=g.points.filter(p=>Number.isFinite(p.value)&&Number.isFinite(p.y)).map((p,i)=>
  '<circle data-fq-point="'+i+'" data-fq-x="'+p.x.toFixed(2)+'" data-fq-y="'+p.y.toFixed(2)+
  '" data-fq-label="'+esc(label(p.period))+'" data-fq-series="'+esc(title)+
  '" data-fq-value="'+esc(new Intl.NumberFormat('vi-VN',{maximumFractionDigits:4}).format(p.value))+
  '" data-fq-unit="tỷ đồng" cx="'+p.x.toFixed(2)+'" cy="'+p.y.toFixed(2)+
  '" r="1.5" fill="currentColor"/>').join('');
 return '<svg class="sparkline" viewBox="0 0 96 32" data-fq-inspect="kpi" data-fq-top="2" data-fq-bottom="30" data-fq-color="#5264dc" tabindex="0" role="img" aria-label="'+
  esc(title+' theo kỳ')+'"><path d="'+g.path+'" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'+dots+'</svg>';
}
function cards(m){return m.metrics.map((k,i)=>{const context=k.value===null?'Chưa có dữ liệu':m.compare?(k.before===null?`Không có số liệu ${label(m.compare)}`:`so với ${label(m.compare)}`):label(m.latest);return`<article class="kpi-card kpi-${i}"><div class="kpi-label"><span>${esc(k.label)}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${k.icon}"/></svg></div><div class="kpi-value">${k.value===null?'—':nf.format(k.value)}<span>tỷ đồng</span></div><div class="kpi-bottom"><div>${k.delta===null?`<span class="kpi-context">${esc(context)}</span>`:`<span class="kpi-change ${k.delta<0?'down':'up'}">${k.delta>0?'+':''}${nf.format(k.delta)}%</span><span class="kpi-context">${esc(context)}</span>`}</div>${sparkline(k.series,k.label)}</div></article>`}).join('');}
function axisNumber(v){return Math.abs(v)>=1e6?nf.format(v/1e6)+' triệu':Math.abs(v)>=1000?nf.format(v/1000)+' nghìn':nf.format(v);}
function periodTicks(points){
 if(!points.length)return[];
 // Reserve first and last axis labels; skip intermediate labels that collide.
 const boxes=points.map((p,i)=>{
  const text=label(p.period),half=Math.max(25,text.length*3.65+5);
  return {i,period:p.period,x:p.x,left:p.x-half,right:p.x+half};
 });
 if(boxes.length===1)return boxes;
 const ticks=[boxes[0]],last=boxes.at(-1),gap=10;
 for(const box of boxes.slice(1,-1)){
  if(box.left>=ticks.at(-1).right+gap&&box.right<=last.left-gap)ticks.push(box);
 }
 ticks.push(last);
 return ticks;
}
function trend(metric){
 if(!metric||!metric.series.some(s=>s.value!==null))return'<div class="chart-empty">Chưa có dữ liệu cho chỉ tiêu này.</div>';
 const g=geometry(metric.series),ticks=Array.from({length:4},(_,i)=>g.lo+(g.hi-g.lo)*i/3),valid=g.points.filter(p=>p.value!==null);
 const axis=ticks.map(v=>'<g><line x1="80" x2="530" y1="'+g.y(v)+'" y2="'+g.y(v)+'" class="chart-gridline"/><text x="72" y="'+(g.y(v)+4)+'" text-anchor="end">'+esc(axisNumber(v))+'</text></g>').join('');
 const shownTicks=new Set(periodTicks(g.points).map(p=>p.i));
 const points=g.points.map((p,i)=>{
  const tick=shownTicks.has(i)?
   '<text class="trend-axis-tick'+(i===0||i===g.points.length-1?' is-edge':'')+'" x="'+p.x+'" y="178" text-anchor="middle">'+esc(label(p.period))+'</text>':'';
  if(p.value===null)return tick;
  const shown=precise.format(p.value),full=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:4}).format(p.value);
  return tick+'<g class="chart-point" tabindex="0" role="img" aria-label="'+esc(label(p.period)+': '+shown+' tỷ đồng')+
   '" data-tooltip="'+esc(label(p.period)+' · '+metric.label+': '+shown+' tỷ đồng')+
   '" data-fq-point="'+i+'" data-fq-x="'+p.x+'" data-fq-y="'+p.y+
   '" data-fq-label="'+esc(label(p.period))+'" data-fq-series="'+esc(metric.label)+
   '" data-fq-value="'+esc(full)+'" data-fq-unit="tỷ đồng">'+
   '<circle cx="'+p.x+'" cy="'+p.y+'" r="12" class="point-hit"/>'+
   '<circle cx="'+p.x+'" cy="'+p.y+'" r="4" class="point-dot"/></g>';
 }).join('');
 return'<svg class="trend-svg" data-fq-inspect="financial" data-fq-top="18" data-fq-bottom="155" data-fq-color="#5264dc" viewBox="0 0 560 190" role="group" tabindex="0" aria-label="'+esc(metric.label)+' theo kỳ, đơn vị tỷ đồng">'+axis+
  '<line x1="80" x2="530" y1="'+g.zero+'" y2="'+g.zero+'" class="zero-line"/><path d="'+g.path+'" class="trend-line"/>'+points+'</svg>'+
  '<div class="chart-readout" aria-live="polite">'+esc(label(valid.at(-1).period))+'<strong>'+precise.format(valid.at(-1).value)+' <span>tỷ đồng</span></strong></div>';
}
function capital(m){
 if(!m.capital)return'<div class="chart-empty">Chưa đủ dữ liệu cơ cấu nguồn vốn.</div>';
 const c=m.capital,length=2*Math.PI*47,e=length*c.equityPercent/100;
 return`<div class="capital-content"><svg class="capital-ring" viewBox="0 0 130 130" role="img" aria-label="Vốn chủ sở hữu ${nf.format(c.equityPercent)} phần trăm tổng nguồn vốn"><circle cx="65" cy="65" r="47" fill="none" stroke="#dce3f5" stroke-width="15"/><circle cx="65" cy="65" r="47" fill="none" stroke="#5264dc" stroke-width="15" stroke-dasharray="${e} ${length-e}" transform="rotate(-90 65 65)"/><text x="65" y="63" text-anchor="middle" class="ring-number">${nf.format(c.equityPercent)}%</text><text x="65" y="82" text-anchor="middle" class="ring-caption">Vốn chủ sở hữu</text></svg><div class="capital-legend"><div><span><i class="equity-swatch"></i>Vốn chủ sở hữu</span><strong>${nf.format(c.equity)} <small>tỷ</small></strong></div><div><span><i class="debt-swatch"></i>Nợ phải trả</span><strong>${nf.format(c.debt)} <small>tỷ</small></strong></div></div></div>`;
}
function render(data,periods,selected='profit',focus=null,compare=null){
 const el=id=>document.getElementById(id),m=model(data,periods,focus,compare);el('overview').hidden=!data||!m.latest;if(!data||!m.latest)return{metric:selected,focus:null,compare:null};
 el('overview-period').textContent=m.compare?`${label(m.latest)} · so với ${label(m.compare)}`:label(m.latest);el('kpi-grid').innerHTML=cards(m);
 const focusSelect=el('overview-focus-period'),compareSelect=el('overview-compare-period'),details=el('overview-compare-details'),descending=[...m.available].reverse();
 if(focusSelect){focusSelect.innerHTML=descending.map(p=>`<option value="${esc(p)}" ${p===m.latest?'selected':''}>${esc(label(p))}</option>`).join('');focusSelect.disabled=descending.length<2;}
 if(compareSelect){const choices=descending.filter(p=>p!==m.latest);compareSelect.innerHTML=choices.map(p=>`<option value="${esc(p)}" ${p===m.compare?'selected':''}>${esc(label(p))}</option>`).join('');compareSelect.disabled=!choices.length;}
 if(details)details.hidden=m.available.length<2;
 const available=m.metrics.filter(k=>k.series.some(p=>p.value!==null));if(!available.some(k=>k.key===selected))selected=available[0]?.key||'';
 el('chart-metric').innerHTML=available.map(k=>`<option value="${k.key}" ${k.key===selected?'selected':''}>${esc(k.label)}</option>`).join('');el('chart-metric').disabled=!available.length;
 el('trend-chart').innerHTML=trend(m.metrics.find(k=>k.key===selected));el('capital-period').textContent=label(m.latest);el('capital-chart').innerHTML=capital(m);return{metric:selected,focus:m.latest,compare:m.compare};
}
root.FinancialDashboard={model,geometry,periodTicks,render,availablePeriods,comparisonPeriods};if(typeof module!=='undefined')module.exports=root.FinancialDashboard;
})(typeof window==='undefined'?globalThis:window);
