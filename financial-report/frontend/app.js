(function(){'use strict';
const $=id=>document.getElementById(id);
const DATA_BASE=new URL(document.currentScript.dataset.base||'../data/',document.currentScript.src||location.href).href;
const BOOT=JSON.parse(document.getElementById('financial-bootstrap')?.textContent||'{}');
const LIVE_BASE=document.documentElement.dataset.hosting==='pages'?DATA_BASE:'https://raw.githubusercontent.com/NCKHtop1/vmews-risk-analytics/financial-report-data/data/';
const MARKET_BASE=document.documentElement.dataset.hosting==='pages'?new URL('market/',location.href).href:'https://raw.githubusercontent.com/NCKHtop1/vmews-risk-analytics/financial-market-data/market/';
const SITE_ACCESS_HASH='0a0667865bc17f9d624bcf11088057bbab46336e7dae65f3d5366f4f7a18333e';
const TERM_INFO={
 'risk-score':{title:'Thang điểm rủi ro',html:'<ul><li><b>0–69,9:</b> Bình thường.</li><li><b>70–84,9:</b> Cần theo dõi.</li><li><b>85–94,9:</b> Cao.</li><li><b>95–100:</b> Rất cao.</li></ul><p><b>Trọng số:</b> độ rộng thị trường 30% · biến động bất thường 20% · thanh khoản & áp lực bán 20% · đồng biến giữa các ngành 20% · tập trung khi thị trường suy yếu 10%.</p><p>Điểm được chuẩn hóa theo lịch sử; dữ liệu trong phiên được điều chỉnh theo thời gian giao dịch trước khi so sánh.</p>'},
 'technical-signals':{title:'Cách đọc nhanh',html:'<ul><li><b>Xu hướng:</b> giá đang đi lên hay đi xuống.</li><li><b>Động lượng:</b> lực tăng/giảm đang mạnh hay yếu.</li><li><b>Thanh khoản:</b> giao dịch nhiều hay ít hơn bình quân.</li><li><b>Dòng tiền:</b> bên mua hay bên bán đang chiếm ưu thế.</li></ul><p class="term-info-note">Volume cao chỉ cho thấy giao dịch sôi động hơn. Muốn nói tiền vào hay ra cần xem thêm CMF, MFI và OBV.</p>'},
 'volume-ratio':{title:'KL/TB20',html:'<ul><li><b>≥ 1,5x:</b> xác nhận mạnh.</li><li><b>1,2–1,5x:</b> xác nhận khá.</li><li><b>1,05–1,2x:</b> cải thiện nhẹ.</li><li><b>0,9–1,05x:</b> gần mức bình quân.</li><li><b>&lt; 0,9x:</b> thanh khoản yếu dần.</li></ul><p class="term-info-note">KL/TB20 chỉ nói mức giao dịch so với 20 phiên gần nhất, không tự nói tiền đang vào hay ra.</p>'},
 'scanner-bias':{title:'Xu hướng và điểm ưu tiên',html:'<p><b>Xu hướng:</b> tín hiệu hiện đang nghiêng tăng, giảm hay trung tính.</p><p><b>Điểm ưu tiên:</b> điểm để xếp mã nào nên xem trước. Điểm cao không có nghĩa là xác suất thắng cao.</p>'},
 'strategy-builder':{title:'Cách dùng trợ lý chiến lược',html:'<ol><li>Xem <b>Trạng thái thị trường</b> trước để biết nhóm chiến lược nào đang phù hợp hơn với độ rộng, xu hướng, động lượng và mức rủi ro hiện tại.</li><li><b>Chiến lược nổi bật</b> xếp hạng theo độ phù hợp trạng thái thị trường, mức xác nhận của tín hiệu và độ chọn lọc trên snapshot đang phát.</li><li>Trong <b>Mã phù hợp</b>, chọn một mã để xem yếu tố ủng hộ, điểm cần thận trọng và điều kiện mất hiệu lực.</li><li>Dùng <b>Tạo và lọc chiến lược</b> phía dưới để sửa rule hoặc tự tạo chiến lược rồi quét trên Core, Liquid hoặc toàn HOSE đủ dữ liệu.</li><li>Khi cần tổng hợp thêm Forecast, Risk, tin tức và BCTC của mã đã chọn, dùng <b>Phân tích sâu</b>.</li></ol><p class="term-info-note">Các điểm “phù hợp hiện tại” là điểm xếp hạng từ snapshot đang có, không thay thế chỉ tiêu backtest lịch sử. Sharpe, OOS và robustness chỉ được hiển thị khi có kết quả kiểm định thực.</p>'},
 'scanner-guide':{title:'Cách dùng bộ lọc kỹ thuật',html:'<ol><li>Chọn <b>Phạm vi</b> muốn quét.</li><li>Dùng các nút MACD, RSI hoặc Volume để lọc tín hiệu.</li><li>Nhìn <b>Bias</b>, RSI và KL/TB20 để biết tín hiệu có được xác nhận thêm hay không.</li><li>Bấm mã cổ phiếu để mở biểu đồ.</li></ol>'},
 'universe-tiers':{title:'Nhóm cổ phiếu',html:'<p><b>Nhóm chính:</b> nhóm mã chính được theo dõi đầy đủ.</p><p><b>Nhóm thanh khoản:</b> nhóm ngoài Core nhưng thanh khoản đủ để cập nhật trong phiên.</p><p><b>Nhóm mở rộng:</b> nhóm mở rộng, chủ yếu dùng dữ liệu cuối ngày khi chưa đạt điều kiện cập nhật trong phiên.</p>'},
 'market-driver':{title:'Động lực / hệ số',html:'<p>Điểm này gom các yếu tố đang tác động lên biến động giá, như sức mạnh so với thị trường, thanh khoản, động lượng và tin gần nhất.</p><p class="term-info-note">Điểm cao hoặc thấp chỉ giúp xếp mức đáng chú ý, không phải xác suất tăng/giảm.</p>'},
 'broker-consensus':{title:'Giá mục tiêu đồng thuận',html:'<p>Lấy giá mục tiêu gần nhất của từng CTCK rồi dùng <b>trung vị</b> làm mức đồng thuận.</p><p>Vùng mục tiêu là khoảng thấp nhất–cao nhất trong các báo cáo đang có.</p><p class="term-info-note">Đây là quan điểm của các CTCK, không phải giá mục tiêu do FinQuery tự đưa ra.</p>'}
};
async function siteDigest(text){const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));return[...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('');}
function setSiteAccess(unlocked){
 document.body.classList.toggle('site-locked',!unlocked);
 const form=$('site-unlock-form'),error=$('site-access-error');
 if(form)form.hidden=unlocked;
 if(error&&unlocked)error.textContent='';
 if(!unlocked)setTimeout(()=>$('site-access-code')?.focus(),0);
 if(unlocked){
  if(location.hash==='#portfolio')window.FinPlatformViews?.openPortfolio?.();
   else if(location.hash==='#risk-monitor')window.FinPlatformViews?.openRisk?.();
  else if(location.hash==='#strategy-builder')window.FinPlatformViews?.openStrategy?.();
 }
}
async function unlockSite(code){
 if(await siteDigest(String(code||'').trim())!==SITE_ACCESS_HASH){const error=$('site-access-error');if(error)error.textContent='Mã truy cập không đúng.';return false;}
 sessionStorage.setItem('finquery-site-access','1');setSiteAccess(true);return true;
}
function closeTermInfo(){
 const pop=$('term-info-popover');if(pop)pop.hidden=true;
 document.querySelectorAll('[data-info-key][aria-expanded=true]').forEach(b=>b.setAttribute('aria-expanded','false'));
}
function openTermInfo(button){
 const item=TERM_INFO[button?.dataset?.infoKey];const pop=$('term-info-popover');if(!item||!pop)return;
 $('term-info-title').textContent=item.title;$('term-info-body').innerHTML=item.html;
 document.querySelectorAll('[data-info-key]').forEach(b=>b.setAttribute('aria-expanded',String(b===button)));
 pop.hidden=false;pop.style.left='12px';pop.style.top='12px';
 const rect=button.getBoundingClientRect(),width=Math.min(370,window.innerWidth-24),left=Math.max(12,Math.min(window.innerWidth-width-12,rect.right-width)),height=pop.offsetHeight,below=rect.bottom+8,top=below+height<=window.innerHeight-12?below:Math.max(12,rect.top-height-8);
 pop.style.left=left+'px';pop.style.top=top+'px';
}
setSiteAccess(sessionStorage.getItem('finquery-site-access')==='1');
$('site-unlock-form')?.addEventListener('submit',e=>{e.preventDefault();unlockSite($('site-access-code')?.value);});
$('term-info-close')?.addEventListener('click',closeTermInfo);
document.addEventListener('click',e=>{const button=e.target.closest?.('[data-info-key]');if(button){e.preventDefault();e.stopPropagation();const pop=$('term-info-popover');if(!pop.hidden&&button.getAttribute('aria-expanded')==='true')closeTermInfo();else openTermInfo(button);return;}const pop=$('term-info-popover');if(pop&&!pop.hidden&&!pop.contains(e.target))closeTermInfo();});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeTermInfo();});
const state={bundle:null,data:null,companies:[],years:[],reports:[],active:'balance_sheet',chartMetric:'profit',overviewPeriod:null,overviewCompare:null,loading:false,controller:null,mode:new URLSearchParams(location.search).get('mode')==='year'?'year':'quarter',fallback:false};
const names={balance_sheet:'Cân đối kế toán',income_statement:'Kết quả kinh doanh',cash_flow:'Lưu chuyển tiền tệ',ratios:'Chỉ số công bố',derived_ratios:'Chỉ số tính từ BCTC',notes:'Thuyết minh',off_balance:'Ngoại bảng'};
const esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const nf=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:2});
const fmt=v=>v==null?'':v===0?'–':v<0?`(${nf.format(-v)})`:nf.format(v);
const label=p=>String(p).includes('-Q')?'Q'+String(p).at(-1)+'/'+String(p).slice(0,4):String(p);
const sorted=a=>[...new Set(a)].sort((a,b)=>String(a).localeCompare(String(b)));
const liveUrl=file=>LIVE_BASE+file+'?v='+Math.floor(Date.now()/300000);
const companyLogoUrl=symbol=>'https://storage.googleapis.com/cdn-entrade/company/'+encodeURIComponent(symbol);
const companyLogoFallback=symbol=>'https://cdn.simplize.vn/simplizevn/logo/'+encodeURIComponent(symbol)+'.jpeg';
const companyLogoFallback2=symbol=>'https://companiesmarketcap.com/img/company-logos/64/'+encodeURIComponent(symbol)+'.VN.png';
function placeholderLogo(symbol){const label=String(symbol||'VN').slice(0,3).toUpperCase(),svg=`<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#eff7ff"/><stop offset="1" stop-color="#ebe9ff"/></linearGradient></defs><rect width="72" height="72" rx="20" fill="url(#g)"/><circle cx="55" cy="16" r="11" fill="#ffffffaa"/><text x="36" y="44" text-anchor="middle" font-family="Arial,sans-serif" font-size="20" font-weight="700" fill="#315dcc">${label}</text></svg>`;return'data:image/svg+xml;charset=UTF-8,'+encodeURIComponent(svg);}
function syncCompanyIdentity(symbol,name='',exchange='HOSE'){
 const img=$('company-logo'),fallback=$('company-logo-fallback'),meta=$('company-meta');
 if(fallback){fallback.textContent=symbol;fallback.hidden=true;}
 if(img){img.alt=(name||symbol)+' logo';img.hidden=false;img.dataset.symbol=symbol;img.dataset.logoStage='0';img.dataset.logoAlt=companyLogoFallback(symbol);img.dataset.logoAlt2=companyLogoFallback2(symbol);img.dataset.logoPlaceholder=placeholderLogo(symbol);img.src=companyLogoUrl(symbol);}
 if(meta)meta.textContent=(exchange||'HOSE')+' · VN100 · Dữ liệu tài chính & thị trường';
}
async function json(url,signal,timeout=12000){const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),timeout);const abort=()=>ctl.abort();signal?.addEventListener('abort',abort,{once:true});try{const r=await fetch(url,{signal:ctl.signal,cache:'no-cache'});if(!r.ok)throw Error('Dữ liệu tạm thời chưa tải được. Vui lòng thử lại.');return await r.json();}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}}
async function marketJson(file,timeout=8000){return window.FinMarketData.get(file,{timeout});}
function watchChange(value){const n=Number(value);return Number.isFinite(n)?(n>0?'+':'')+n.toFixed(2)+'%':'—';}
function watchMove(row){if(row?.isNew)return'<em class="watch-new">MỚI</em>';const n=Number(row?.rankChange);if(n>0)return'<em class="watch-up">↑'+Math.abs(n)+'</em>';if(n<0)return'<em class="watch-down">↓'+Math.abs(n)+'</em>';return'<em class="watch-flat">•</em>';}
function vnMarketPhase(ts=Date.now()){const d=new Date(ts),p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d).filter(x=>x.type!=='literal').map(x=>[x.type,x.value])),minutes=Number(p.hour)*60+Number(p.minute);if(['Sat','Sun'].includes(p.weekday))return'CLOSED';if(minutes<9*60)return'PREOPEN';if(minutes<=11*60+30)return'MORNING';if(minutes<13*60)return'LUNCH';if(minutes<=14*60+45)return'AFTERNOON';return'CLOSED';}
function vnMarketLive(){const phase=vnMarketPhase();return phase==='MORNING'||phase==='AFTERNOON';}
function renderTodayWatch(data){
 const box=$('quick-tickers'),track=$('quick-tickers-track'),status=$('today-watch-status'),label=$('today-watch-label');if(!box||!track)return;
 const now=Date.now(),sourceTime=Date.parse(data?.sourceTime||''),checkedAt=Date.parse(data?.checkedAt||''),futureSource=Number.isFinite(sourceTime)&&sourceTime>now+5*60*1000,futureCheck=Number.isFinite(checkedAt)&&checkedAt>now+5*60*1000;
 const vnDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const futureDate=Boolean(data?.sourceDate&&data.sourceDate>vnDay),invalidFuture=futureSource||futureCheck||futureDate;
 const items=!invalidFuture&&Array.isArray(data?.items)?data.items.filter(x=>state.companies.some(c=>c.symbol===x.symbol)).slice(0,8):[];
 const priorSession=Boolean(data?.sourceDate&&data.sourceDate<vnDay);if(label){label.hidden=!invalidFuture&&priorSession;label.textContent=invalidFuture?'DỮ LIỆU CHƯA HỢP LỆ':'ĐÁNG XEM HÔM NAY';}
 const live=vnMarketLive(),stale=live&&(!Number.isFinite(checkedAt)||now-checkedAt>30*60000),phase=vnMarketPhase();
 if(status){const mode=invalidFuture?'CHƯA CẬP NHẬT':live?(stale?'ĐANG ĐỒNG BỘ':'TRONG PHIÊN'):(phase==='LUNCH'?'CHỐT PHIÊN SÁNG':'CHỐT PHIÊN');status.textContent=mode+(Number.isFinite(checkedAt)?' · '+new Date(checkedAt).toLocaleTimeString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit'}):'');}
 if(invalidFuture){track.classList.remove('is-running');track.innerHTML='<span class="quick-tickers-loading">Chưa có dữ liệu phiên phù hợp.</span>';return;}
 if(!items.length){track.classList.remove('is-running');track.innerHTML='<span class="quick-tickers-loading">Chưa có tín hiệu đủ mạnh.</span>';return;}
 const rowHTML=row=>{const reasons=(row.reasons||[]).join(' · '),score=Number(row.score),title=[reasons,Number.isFinite(score)?'Điểm theo dõi '+score+'/100':''].filter(Boolean).join(' · '),chg=Number(row.changePct),cls=Number.isFinite(chg)?(chg>0?'positive':chg<0?'negative':'neutral'):'neutral';return'<button type="button" class="quick-watch-button '+cls+'" data-symbol="'+esc(row.symbol)+'" title="'+esc(title)+'"><strong>'+esc(row.symbol)+'</strong><span>'+esc(watchChange(chg))+'</span>'+watchMove(row)+'</button>';};
 const pieces=items.map(rowHTML);track.innerHTML=(pieces.length>3?pieces.concat(pieces):pieces).join('');track.classList.toggle('is-running',pieces.length>3);
}
async function loadTodayWatch(){try{const committed=window.FinMarketData?.currentBundle?.(),data=committed?.watch||await marketJson('watch-today.json');renderTodayWatch(data);}catch{const track=$('quick-tickers-track'),status=$('today-watch-status');if(status)status.textContent='TRONG PHIÊN';if(track){track.classList.remove('is-running');track.innerHTML='<span class="quick-tickers-loading">Đang tải tín hiệu…</span>';}}}
function error(message){$('error').hidden=!message;$('error').textContent=message||'';}
function reportPeriods(s,mode){return sorted(s.rows.flatMap(r=>Object.keys(r.values).filter(p=>Number.isFinite(r.values[p])).map(p=>mode==='quarter'?p:Number(p))));}
function eligible(){if(!state.data||!state.reports.length)return[];const ss=state.data.sections.filter(s=>state.reports.includes(s.id));return ss.length?ss.map(s=>s.periods).reduce((a,b)=>a.filter(p=>b.includes(p))):[];}
const MAX_EXPORT_YEARS=10, MAX_EXPORT_QUARTERS=40;
function exportLimit(){return state.mode==='quarter'?MAX_EXPORT_QUARTERS:MAX_EXPORT_YEARS;}
function exportLimitText(){return state.mode==='quarter'?'40 quý (tương đương 10 năm)':'10 năm';}
function checkData(d,symbol,mode='year'){
 if(d.symbol!==symbol||!Array.isArray(d.sections)||!d.sections.length)throw Error('Không tìm thấy báo cáo phù hợp.');
 const pattern=mode==='quarter'?/^\d{4}-Q[1-4]$/:/^\d{4}$/;const sectionIds=new Set();
 for(const s of d.sections){if(sectionIds.has(s.id)||!Array.isArray(s.rows)||!s.rows.length)throw Error('Báo cáo chưa có chỉ tiêu hợp lệ.');sectionIds.add(s.id);const rowIds=new Set();
  for(const r of s.rows){if(s.id!=='ratios'&&r.unit==='triệu đồng'&&['outstanding_shares_volume','treasury_stocks_volume','foreign_currencies'].includes(r.id)){r.unit=r.id==='foreign_currencies'?'nguyên tệ':'cổ phiếu';r.values=Object.fromEntries(Object.entries(r.values).map(([y,v])=>[y,v==null?null:Math.round(v*1000000)]));}
   if(!r.label||rowIds.has(r.id)||!r.values||Object.entries(r.values).some(([p,v])=>!pattern.test(p)||(v!==null&&!Number.isFinite(v))))throw Error('Dữ liệu chưa qua kiểm tra định dạng.');rowIds.add(r.id);
  }s.periods=reportPeriods(s,mode);s.years=s.periods;
 }d.periodType=mode;d.periods=d.sections.filter(s=>['balance_sheet','income_statement','cash_flow'].includes(s.id)).map(s=>s.periods).reduce((a,b)=>a.filter(p=>b.includes(p)),d.sections[0].periods);
 if(mode==='year'&&d.quarterly)checkData(d.quarterly,symbol,'quarter');return FinancialMetrics.decorate(d);
}
function setMode(mode,preserve=false){
 if(!['year','quarter'].includes(mode))throw Error('Kỳ báo cáo không hợp lệ.');state.mode=mode;state.overviewPeriod=null;state.overviewCompare=null;
 if(!state.bundle)return;
 state.data=mode==='quarter'?state.bundle.quarterly:state.bundle;
 document.querySelectorAll('input[name="period-type"]').forEach(b=>{b.checked=b.value===mode;});
 $('recent-years').textContent=mode==='quarter'?'4 quý gần nhất':'3 năm gần nhất';
 $('all-years').textContent=mode==='quarter'?'Tối đa 40 quý':'Tối đa 10 năm';
 if(!state.data){state.years=[];state.reports=[];$('report-options').replaceChildren();$('availability').textContent=`${state.bundle.symbol}: chưa có dữ liệu ${mode==='quarter'?'quý':'năm'}.`;$('year-options').replaceChildren();renderPreview();return;}
 state.reports=preserve?state.reports.filter(id=>state.data.sections.some(s=>s.id===id)):state.data.sections.filter(s=>!['ratios','derived_ratios','notes'].includes(s.id)).map(s=>s.id);
 state.years=preserve?state.years.filter(p=>eligible().includes(p)):eligible().slice(mode==='quarter'?-4:-6);
 const updated=state.data.updatedAt;const date=updated?new Date(updated).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'short'}):'chưa xác định';
 $('updated-at').textContent='Dữ liệu cập nhật '+date;
 const refreshState=String(state.data.refreshStatus||'').toLowerCase();
 $('data-state').textContent=state.fallback?'Bản đã lưu':refreshState==='partial'?'Có dữ liệu · một phần dùng bản trước':refreshState==='retained'?'Bản gần nhất':'Có dữ liệu';
 $('data-state').className='status-badge '+(refreshState==='partial'?'warning':'ready');
 const url=new URL(location.href);url.searchParams.set('symbol',state.bundle.symbol);url.searchParams.set('mode',mode);history.replaceState(null,'',url);
 renderReports();update();
}
function renderYears(){
 const available=eligible(),all=sorted(state.data?.sections.flatMap(s=>s.periods)||[]);state.years=state.years.filter(p=>available.includes(p)).slice(-exportLimit());
 const checkbox=p=>`<label class="year-option"><input type="checkbox" value="${p}" ${state.years.includes(p)?'checked':''} ${!available.includes(p)?'disabled':''} aria-label="${state.mode==='quarter'?'Quý '+String(p).at(-1)+' năm '+String(p).slice(0,4):'Năm '+p}"><span>${state.mode==='quarter'?'Q'+String(p).at(-1):p}</span></label>`;
 $('year-options').classList.toggle('quarter-grid',state.mode==='quarter');
 $('year-options').innerHTML=state.mode==='quarter'?[...new Set(all.map(p=>p.slice(0,4)))].reverse().map(y=>`<div class="period-year">${y}</div><div class="quarter-row">${[1,2,3,4].map(q=>y+'-Q'+q).map(checkbox).join('')}</div>`).join(''):all.map(checkbox).join('');
 $('availability').textContent=available.length?`${state.data.symbol} · ${label(available[0])}–${label(available.at(-1))} · ${available.length} ${state.mode==='quarter'?'quý':'năm'}`:'Chưa có kỳ phù hợp.';
}
function renderReports(){if(!state.data)return;$('report-options').innerHTML=state.data.sections.map(s=>`<div class="report-option"><input type="checkbox" id="report-${esc(s.id)}" value="${esc(s.id)}" ${!s.periods.length?'disabled':''} ${state.reports.includes(s.id)?'checked':''}><label for="report-${esc(s.id)}">${esc(names[s.id]||s.name)}${s.qualityStatus==='periods_unverified'?' · Chưa khớp kỳ':''}</label><small>${s.rows.filter(r=>Object.values(r.values).some(v=>v!==null)).length}</small></div>`).join('');}
function renderPreview(){
 const overview=FinancialDashboard.render(state.data,state.years,state.chartMetric,state.overviewPeriod,state.overviewCompare);state.chartMetric=overview.metric;state.overviewPeriod=overview.focus;state.overviewCompare=overview.compare;
 const reports=state.data?.sections.filter(s=>state.reports.includes(s.id))||[];if(!reports.some(s=>s.id===state.active))state.active=reports[0]?.id||'';
 $('report-tabs').innerHTML=reports.map(s=>`<button type="button" role="tab" id="tab-${esc(s.id)}" aria-selected="${state.active===s.id}" data-report="${esc(s.id)}">${esc(names[s.id]||s.name)}</button>`).join('');const section=reports.find(s=>s.id===state.active);
 $('unit-caption').textContent=['ratios','derived_ratios'].includes(section?.id)?'Đơn vị theo chỉ tiêu':section?.basis==='year_to_date'?'Triệu đồng · Lũy kế':'Triệu đồng';
 if(!section||!state.years.length){$('table-container').innerHTML='<div class="empty-state"><h3>Chọn kỳ và nội dung báo cáo</h3><p></p></div>';}
 else{$('table-container').innerHTML=`<table aria-label="${esc(section.name)}"><thead><tr><th scope="col">CHỈ TIÊU</th>${state.years.map(p=>`<th scope="col">${label(p)}</th>`).join('')}</tr></thead><tbody>${section.rows.map(r=>`<tr class="${r.bold?'bold':''}"><td>${esc(r.label)}${r.unit&&(r.unit!=='triệu đồng'||['ratios','derived_ratios'].includes(section.id))&&!r.label.toLowerCase().includes(r.unit.toLowerCase())?` <span class="muted">(${esc(r.unit)})</span>`:''}</td>${state.years.map(p=>`<td>${fmt(r.values[String(p)])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;}
 const count=section?.rows.filter(r=>state.years.some(p=>r.values[String(p)]!==null&&r.values[String(p)]!==undefined)).length||0;const unit=state.mode==='quarter'?'quý':'năm';
 $('row-count').textContent=`${count} chỉ tiêu · ${state.years.length} ${unit}`;$('summary').textContent=`${reports.length} báo cáo · ${state.years.length} ${unit}`;$('download').disabled=state.loading||!reports.length||!state.years.length;
}
function update(){renderYears();renderPreview();$('download-status').textContent='';}
async function loadCompany(raw){
 const match=state.companies.find(c=>c.symbol===raw.trim().toUpperCase()||c.name.toLowerCase()===raw.trim().toLowerCase());const symbol=match?.symbol||raw.trim().split(/[\s—–]/)[0].toUpperCase();
 if(!state.companies.some(c=>c.symbol===symbol)){syncCompanyIdentity(symbol,'','');state.controller?.abort();state.bundle=null;state.data=null;state.years=[];state.reports=[];state.loading=false;$('report-options').replaceChildren();$('year-options').replaceChildren();$('availability').textContent='Hãy chọn một doanh nghiệp VN100.';$('data-state').textContent='Mã ngoài VN100';$('preview-title').textContent=symbol;$('company-name').textContent='';$('updated-at').textContent='—';$('refresh-data').disabled=false;renderPreview();error('Trang này hỗ trợ các doanh nghiệp thuộc VN100. Hãy chọn một mã trong danh sách.');return;}
 window.FinancialMarket?.select(symbol,state.companies);
 window.dispatchEvent(new CustomEvent('finquery:symbol-change',{detail:{symbol}}));
 state.controller?.abort();const ctl=new AbortController();state.controller=ctl;state.loading=true;state.bundle=null;state.data=null;state.years=[];state.reports=[];state.overviewPeriod=null;state.overviewCompare=null;$('ticker').value=symbol;error('');$('download').disabled=true;$('refresh-data').disabled=true;$('data-state').className='status-badge';$('data-state').textContent='Đang tải';$('availability').textContent='Đang kiểm tra kỳ có dữ liệu…';$('report-options').replaceChildren();$('year-options').replaceChildren();$('report-tabs').replaceChildren();$('preview-title').innerHTML=`${esc(symbol)} <span>/ Báo cáo tài chính</span>`;$('company-name').textContent=match?.name||symbol;syncCompanyIdentity(symbol,match?.name||symbol,match?.exchange||'HOSE');$('table-container').innerHTML='<div class="empty-state"><span class="loading-ring"></span><h3>Đang tải báo cáo</h3><p></p></div>';
 FinancialDashboard.render(null,[]);
 try{
  let d;state.fallback=false;
  try{d=checkData(await json(liveUrl(symbol+'.json'),ctl.signal),symbol);}
  catch(e){if(ctl.signal.aborted)throw e;state.fallback=true;d=BOOT.datasets?.[symbol]?structuredClone(BOOT.datasets[symbol]):await json(DATA_BASE+symbol+'.json',ctl.signal);d=checkData(d,symbol);}
  if(ctl.signal.aborted)return;state.bundle=d;state.active='balance_sheet';$('company-name').textContent=d.name||match?.name||symbol;syncCompanyIdentity(symbol,d.name||match?.name||symbol,d.exchange||match?.exchange||'HOSE');$('company-description').textContent='VN100 · '+(d.exchange||match?.exchange||'HOSE');document.querySelectorAll('[data-symbol]').forEach(b=>b.classList.toggle('active',b.dataset.symbol===symbol));
  setMode(state.mode);
 }catch(e){if(ctl.signal.aborted)return;error(`${symbol} chưa tải được báo cáo trong lần này. Hãy bấm Làm mới để thử lại.`);$('data-state').textContent='Chưa tải được';$('availability').textContent='Chưa mở lựa chọn kỳ cho mã này.';$('table-container').innerHTML='<div class="empty-state"><h3>Chưa có báo cáo để tải</h3><p>Thử tải lại hoặc chọn doanh nghiệp khác.</p></div>';$('row-count').textContent='0 chỉ tiêu';$('updated-at').textContent='—';$('summary').textContent='Chưa có báo cáo';}
 finally{if(!ctl.signal.aborted){state.loading=false;$('refresh-data').disabled=false;if(state.data)update();}}
}
function setupBatchExport(){
 const open=document.createElement('button');
 open.id='fq-batch-open';
 open.type='button';
 open.textContent='Tải nhiều mã';
 open.setAttribute('aria-haspopup','dialog');
 $('download').after(open);
 const dialog=document.createElement('dialog');
 dialog.id='fq-batch';
 dialog.setAttribute('aria-labelledby','fq-batch-title');
 dialog.innerHTML=`
 <style>
 #fq-price-open,#fq-board-open{background:#1556bd;color:#fff;font:inherit;font-size:13px;font-weight:650;cursor:pointer;border:none;border-radius:9px;padding:10px 14px}
 #fq-price-open:hover,#fq-board-open:hover{background:#103f90}
 #fq-batch [hidden]{display:none!important}
 #fq-price:not([hidden]),#fq-fin:not([hidden]){display:grid;gap:12px}
 #fq-batch .fq-dates{display:flex;gap:8px;flex-wrap:wrap}
 #fq-batch .fq-dates label{display:grid;flex:1 1 130px;min-width:0;gap:5px;color:#415673;background:white}
 #fq-batch .fq-dates input,#fq-batch .fq-dates select{width:100%;min-width:0;padding:3px;border:0;color:#172b49;font:inherit;background:white}
 #fq-batch-open{width:100%;padding:11px;margin-top:8px;background:#eff5ff;border:1px solid #cddffc;color:#1856ad;border-radius:10px;font:inherit;font-weight:650;cursor:pointer}
 #fq-batch-open:hover{background:#deebff}
 #fq-batch-open:disabled{opacity:.55;cursor:default}
 #fq-batch{box-sizing:border-box;width:min(900px,96vw);max-height:94dvh;border:0;border-radius:20px;padding:0;color:#172b49;background:white;margin:auto;box-shadow:0 20px 80px #03183944;font-size:14px;line-height:1.45;overscroll-behavior:contain}
 #fq-batch::backdrop{background:#10254583;backdrop-filter:blur(3px)}
 #fq-batch :where(div,section,button,input,select,label){box-sizing:border-box}
 #fq-batch fieldset{border:0;padding:0;margin:0;min-width:0}
 #fq-batch header,#fq-batch footer,#fq-batch .fq-line,#fq-batch .fq-title,#fq-batch .fq-tools,#fq-batch .fq-group,#fq-batch .fq-picked,#fq-preview,#fq-batch .fq-actions{display:flex;align-items:center;gap:8px}
 #fq-batch header,#fq-batch footer,#fq-batch .fq-line{justify-content:space-between;flex-wrap:wrap}
 #fq-batch header,#fq-batch footer{padding:13px 21px;background:white}
 #fq-batch header{position:sticky;top:0;z-index:2;border-bottom:1px solid #e3eaf3}
 #fq-batch .fq-title svg{color:#215cf0;background:#ebf2ff;padding:8px;border-radius:11px;box-sizing:content-box}
 #fq-batch h2{margin:0;font-size:18px;color:inherit;letter-spacing:-.35px}
 #fq-batch button,#fq-batch select{padding:8px 11px;color:#2356bc;background:#eef4ff;border:0;border-radius:8px;font:inherit;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap}
 #fq-batch button:hover:not(:disabled){background:#dfeaff}
 #fq-batch button:disabled{opacity:.56;cursor:default}
 #fq-batch :focus-visible{outline:2px solid #3167ff;outline-offset:1px}
 #fq-batch .fq-layout{display:grid;grid-template-rows:minmax(0,1fr);grid-template-columns:215px minmax(0,1fr);height:clamp(255px,39dvh,410px)}
 #fq-rail,#fq-symbols,#fq-periods{overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#c3d0e2 transparent}
 #fq-rail{background:#f6f8fc;border-right:1px solid #e6edf6;padding:10px}
 #fq-batch #fq-rail button{display:flex;align-items:center;justify-content:space-between;background:transparent;color:#415673;width:100%;padding:8px;font-size:12px;text-align:left;white-space:normal;gap:4px}
 #fq-batch #fq-rail button:hover{background:#edf1fa}
 #fq-batch #fq-rail button[aria-pressed=true],#fq-batch #fq-total[aria-pressed=true]{color:#174ece;background:#e2ecff}
 #fq-rail b{font-size:11px;font-variant-numeric:tabular-nums}
 #fq-batch #fq-rail small{padding:12px 8px 5px;font-weight:700;letter-spacing:1px;font-size:10px;border-top:1px solid #dde5f2;margin-top:7px}
 #fq-batch #fq-mobile{display:none}
 #fq-batch .fq-main{min-width:0;min-height:0;display:flex;flex-direction:column;padding:14px 18px 0;gap:8px}
 #fq-batch .fq-tools{flex-shrink:0}
 #fq-batch .fq-searchbox{display:flex;align-items:center;flex:1;min-width:0;border:1px solid #cdd8e8;border-radius:10px;color:#617898;padding:0 11px;gap:7px}
 #fq-batch .fq-searchbox:focus-within{border-color:#386fff;box-shadow:0 0 0 3px #edf3ff}
 #fq-batch #fq-search{width:100%;min-width:0;height:38px;background:white;color:#142944;border:0;outline:0;box-shadow:none;padding:0;font:inherit;font-size:13px}
 #fq-batch #fq-all{min-height:39px}
 #fq-symbols{flex:1;padding:0 5px 12px 2px}
 #fq-batch .fq-group{padding:7px 0;font-size:13px}
 #fq-batch .fq-group span{font-size:11px;color:#647995}
 #fq-batch .fq-group button,#fq-batch #fq-clear{margin-left:auto;background:transparent;padding:5px 4px;color:#1f56ce}
 #fq-batch .fq-codes,#fq-periods{display:grid;grid-template-columns:repeat(auto-fill,minmax(82px,1fr));gap:6px}
 #fq-batch .fq-codes label,#fq-batch #fq-periods label,#fq-batch .fq-fields label{display:flex;align-items:center;gap:7px;padding:8px 9px;border:1px solid #dce4ef;border-radius:9px;cursor:pointer;font-size:12px;font-weight:600;color:#263e5d}
 #fq-batch label:has(input[type=checkbox]:checked){background:#eff5ff;border-color:#9bb8ff!important;color:#144bbf!important}
 #fq-batch label:has(input[type=checkbox]):hover{border-color:#658fff}
 #fq-batch input[type=checkbox]{appearance:auto;display:block;position:static;opacity:1;width:15px;height:15px;margin:0;accent-color:#205af1}
 #fq-batch .fq-picked{background:#f8faff;border-block:1px solid #e6edf6;padding:8px 20px;min-height:50px}
 #fq-batch #fq-preview{min-width:0;overflow:auto;gap:5px}
 #fq-batch #fq-preview button{padding:4px 8px;color:#1b488a;background:white;border:1px solid #dce5f2}
 #fq-batch .fq-empty{display:grid;justify-items:center;gap:10px;padding:30px 0;color:#60728a}
 #fq-batch #fq-price,#fq-batch #fq-fin{padding:13px 20px;gap:10px}
 #fq-batch .fq-actions{flex-wrap:wrap;gap:6px}
 #fq-batch .fq-actions button{background:#f1f4f9;color:#445973}
 #fq-batch .fq-actions button[aria-pressed=true]{background:#235bed;color:white}
 #fq-batch .fq-actions strong{margin-right:6px;font-size:13px}
 #fq-batch .fq-dates label{padding:6px 10px;gap:1px;font-size:11px;cursor:pointer}
 #fq-batch .fq-dates input,#fq-batch .fq-dates select{font-size:13px;font-weight:600;padding:2px 0}
 #fq-periods{max-height:140px;grid-template-columns:repeat(auto-fill,minmax(105px,1fr))}
 #fq-batch footer{position:sticky;bottom:0;background:#fff;border-top:1px solid #e3eaf3;z-index:1}
 #fq-batch #fq-save{background:#2059ea;color:white;font-size:14px;padding:11px 23px;border-radius:10px}
 #fq-batch #fq-save:hover:not(:disabled){background:#1547ca}
 #fq-batch #fq-count{font-size:13px}
 #fq-batch small{display:block;color:#60728a;font-size:11px;line-height:1.5}
 #fq-batch #fq-result{max-height:95px;overflow:auto;white-space:pre-line;overflow-wrap:anywhere;width:100%;font-size:13px}
 #fq-batch #fq-result:empty{display:none}
 @media(max-width:680px){
 #fq-batch{width:100vw;max-width:100vw;max-height:96dvh;margin:auto auto 0;border-radius:18px 18px 0 0}
 #fq-batch .fq-layout{grid-template-columns:minmax(0,1fr);height:clamp(290px,42dvh,380px)}
 #fq-batch #fq-mobile{display:block;flex-shrink:0;width:100%;min-height:38px}
 #fq-rail{display:none}
 #fq-batch header,#fq-batch footer,#fq-batch .fq-picked,#fq-batch #fq-price,#fq-batch #fq-fin{padding:10px 12px}
 #fq-batch .fq-main{padding:10px 12px 0}
 #fq-batch #fq-search{font-size:16px}
 #fq-batch .fq-codes{grid-template-columns:repeat(auto-fill,minmax(73px,1fr))}
 #fq-batch .fq-codes label{padding:10px 6px;gap:5px}
 #fq-batch .fq-actions strong{width:100%}
 #fq-batch .fq-actions button{padding:8px}
 #fq-batch .fq-dates label{flex:1 1 125px}
 #fq-batch footer{padding-bottom:max(12px,env(safe-area-inset-bottom))}
 }
 </style>
 <header><div class="fq-title"><svg width="23" height="23" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg><h2 id="fq-batch-title">Tải báo cáo tài chính</h2></div><button id="fq-close" aria-label="Đóng hoặc hủy tải">✕</button></header>
 <fieldset><div class="fq-body">
 <div class="fq-layout">
 <div id="fq-rail" role="group" aria-label="Lọc theo ngành"></div>
 <div class="fq-main">
 <select id="fq-mobile" aria-label="Lọc theo ngành"></select>
 <div class="fq-tools"><div class="fq-searchbox"><svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg><input id="fq-search" type="search" aria-label="Tìm mã, công ty hoặc ngành" placeholder="Tìm ngành, công ty hoặc nhập FPT, MBB"></div><button id="fq-all">Chọn tất cả</button></div>
 <div id="fq-symbols" role="group" aria-label="Mã cổ phiếu"></div>
 </div></div>
 <div class="fq-picked"><button type="button" id="fq-total" title="Xem các mã đã chọn"></button><div id="fq-preview"></div><button id="fq-clear">Xóa tất cả</button></div>
 <div id="fq-price" hidden>
 <div class="fq-actions"><strong>Khoảng thời gian</strong><button id="fq-m1">1 tháng</button><button id="fq-m3">3 tháng</button><button id="fq-m6">6 tháng</button><button id="fq-m12">1 năm</button><button id="fq-m36">3 năm</button><button id="fq-m60">5 năm</button></div>
 <div class="fq-dates"><label>Từ ngày<input type="date" id="fq-from"></label><label>Đến ngày<input type="date" id="fq-to"></label><label>Định dạng<select id="fq-format"><option value="xlsx">Excel (.xlsx)</option><option value="csv">CSV (.csv)</option></select></label></div>
 <div class="fq-actions fq-fields"><strong>Dữ liệu</strong><label><input type="checkbox" checked id="fq-open">Mở cửa</label><label><input type="checkbox" checked id="fq-high">Cao nhất</label><label><input type="checkbox" checked id="fq-low">Thấp nhất</label><label><input type="checkbox" checked id="fq-close-price">Đóng cửa</label><label><input type="checkbox" checked id="fq-volume">Khối lượng</label></div>
 <small>Giá theo đồng · Khối lượng theo cổ phiếu · Phiên hôm nay có thể chưa chốt. Trên 60.000 dòng, chọn CSV.</small>
 </div>
 <div id="fq-fin"><div class="fq-line"><strong>Kỳ báo cáo</strong><div class="fq-actions"><button id="fq-quarter">Theo quý</button><button id="fq-year">Theo năm</button><button id="fq-recent"></button><button id="fq-reset">Bỏ chọn kỳ</button></div></div>
 <div class="fq-grid" id="fq-periods" role="group" aria-label="Kỳ báo cáo"></div>
 <small id="fq-info"></small></div>
 </div></fieldset>
 <footer><div id="fq-result" role="status"></div><strong id="fq-count"></strong><button id="fq-save"></button></footer>`;
 document.body.append(dialog);
 let selected,periods,mode,reports,bundle,companies,visible,job,fallback;
 const result=$('fq-result'), save=$('fq-save'), search=$('fq-search');
 const from=$('fq-from'),to=$('fq-to'),format=$('fq-format');
 let pricing=false;
 const fields=['open','high','low','close','volume'];
 const columns=()=>fields.filter(k=>$(k==='close'?'fq-close-price':'fq-'+k).checked);
 const iso=d=>d.toISOString().slice(0,10);
 const today=()=>iso(new Date(Date.now()+7*3600000));
 function highlightMonths(months){
  for(const n of [1,3,6,12,36,60])$('fq-m'+n).setAttribute('aria-pressed',String(months===n));
 }
 function range(months){
  highlightMonths(months);
  const d=new Date(today()+'T00:00:00Z'),day=d.getUTCDate();
  to.value=to.max=from.max=today();
  d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()-months);
  d.setUTCDate(Math.min(day,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));
  from.value=iso(d);summary();
 }
 function openPrices(){
  pricing=true;
  $('fq-batch-title').textContent='Tải dữ liệu giá';
  $('fq-fin').hidden=true;$('fq-price').hidden=false;
  const list=window.FinancialMarket?.exportCompanies?.();
  companies=(list?.length?list:state.companies).filter(c=>/^[A-Z0-9]{3,10}$/.test(c.symbol));
  const code=$('market-symbol').textContent.trim();
  selected=new Set(companies.some(c=>c.symbol===code)?[code]:[]);
  prepareList();
  if(!to.value)range(12);
  else from.max=to.max=today();
  symbols();dialog.showModal();dialog.scrollTop=0;
 }
 $('fq-top-open').onclick=$('fq-price-open').onclick=$('fq-board-open').onclick=openPrices;
 for(const n of [1,3,6,12,36,60])$('fq-m'+n).onclick=()=>range(n);
 $('fq-price').onchange=e=>{if(e?.target===from||e?.target===to)highlightMonths(0);summary();};
 function priceSummary(){
  const reason=!from.value||!to.value?'Chọn đủ hai ngày.':from.value>to.value?'Ngày bắt đầu phải trước hoặc trùng ngày kết thúc.':to.value>today()?'Ngày kết thúc không được sau hôm nay.':!columns().length?'Chọn ít nhất một cột dữ liệu.':'';
  $('fq-count').textContent=selected.size+' mã · '+columns().length+' chỉ tiêu';
  save.disabled=!selected.size||!!reason;
  save.textContent=format.value==='csv'?'Tải CSV':'Tải Excel';
  result.textContent=reason;
 }
 async function prices(){
  const queue=[...selected].sort(),keys=columns(),start=from.value,end=to.value;
  const heads=['Mã','Ngày',...keys.map(k=>({open:'Mở cửa (VND)',high:'Cao nhất (VND)',low:'Thấp nhất (VND)',close:'Đóng cửa (VND)',volume:'Khối lượng (CP)'})[k])];
  const parts=new Map(),notes=[],csv=format.value==='csv';
  let done=0,total=0;
  job=new AbortController();
  const signal=job.signal;
  dialog.querySelector('fieldset').disabled=true;save.disabled=true;
  $('fq-close').textContent='Hủy tải';result.textContent='Đang tải lịch sử giá…';
  async function worker(){
   while(queue.length&&!signal.aborted){
    const code=queue.shift();
    try{
     const raw=await window.FinMarketData.get('history/'+code+'.json',{signal,timeout:20000});
     if(signal.aborted)return;
     if(raw?.symbol!==code||raw.unit!=='VND'||raw.interval!=='1D'||!Array.isArray(raw.bars))throw Error();
     const all=window.FinChartMath.cleanBars(raw.bars,false);
     const bars=all.filter(b=>b.time>=start&&b.time<=end);
     if(!bars.length){notes.push(code+' — không có phiên trong khoảng đã chọn.');continue;}
     if(raw.status==='retained')notes.push(code+' — bản đã lưu.');
     if(all.length!==raw.bars.length)notes.push(code+' — đã lọc phiên trùng hoặc không hợp lệ.');
     if(start<all[0].time||end>all.at(-1).time)notes.push(code+' — có dữ liệu từ '+bars[0].time+' đến '+bars.at(-1).time+'.');
     total+=bars.length;
     const rows=bars.map(b=>[code,b.time,...keys.map(k=>b[k])]);
     parts.set(code,csv?rows.map(row=>row.join(',')+'\r\n').join(''):rows);
    }catch{if(!signal.aborted)notes.push(code+' — không tải được lịch sử giá hợp lệ.');}
    finally{result.textContent='Đã xử lý '+(++done)+'/'+selected.size+' mã · '+total.toLocaleString('vi-VN')+' dòng';}
   }
  }
  try{
   await Promise.all(Array.from({length:Math.min(4,queue.length)},worker));
   if(signal.aborted){result.textContent='Đã hủy tải.';return;}
   if(!csv&&total>60000){result.textContent='Có '+total.toLocaleString('vi-VN')+' dòng. Chọn CSV để tải toàn bộ hoặc thu hẹp khoảng ngày để tải Excel.';return;}
   if(total){
    const ordered=[...parts.keys()].sort().map(k=>parts.get(k));
    const blob=csv?new Blob(['\uFEFF',heads.join(',')+'\r\n',...ordered],{type:'text/csv;charset=utf-8'}):new Blob([FinancialXlsx.prices(heads,ordered.flat())],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    const link=document.createElement('a'),url=URL.createObjectURL(blob);
    link.href=url;link.download='FinQuery_'+(parts.size===1?[...parts.keys()][0]:parts.size+'_ma')+'_'+start+'_'+end+(csv?'.csv':'.xlsx');
    dialog.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
   }
   result.textContent=[(total?'Đã tạo tệp':'Không có dữ liệu')+' · '+parts.size+'/'+selected.size+' mã · '+total.toLocaleString('vi-VN')+' dòng',...notes].join('\n');
  }catch{result.textContent='Không tạo được tệp. Hãy thử CSV hoặc chọn ít mã hơn.';}
  finally{job=null;dialog.querySelector('fieldset').disabled=false;$('fq-close').textContent='✕';save.disabled=false;}
 }
 function summary(){
  if(pricing)return priceSummary();
  $('fq-count').textContent=selected.size+' mã · '+periods.size+' '+(mode==='year'?'năm':'quý');
  save.disabled=!selected.size||!periods.size;
  save.textContent=selected.size>1?'Tải ZIP':'Tải Excel';
  result.textContent='';
 }
 function tick(value,title,checked){
  return '<label title="'+esc(title)+'"><input type="checkbox" value="'+esc(value)+'" '+(checked?'checked':'')+'>'+esc(label(value))+'</label>';
 }
 let scope='all',groups=[],members=new Map(),lookup=new Map(),watched=new Set();
 const rail=$('fq-rail'),mobile=$('fq-mobile'),grid=$('fq-symbols');
 function prepareList(){
  scope='all';search.value='';
  watched=new Set(window.FinancialMarket?.exportWatch?.()||[]);
  const byIndustry=new Map();
  members=new Map();lookup=new Map();
  for(const c of companies){
   const group=window.FinancialMarket?.exportSector?.(c.symbol)||'Khác';
   if(!byIndustry.has(group))byIndustry.set(group,[]);
   byIndustry.get(group).push(c);
   members.set(c.symbol,group);
   lookup.set(c.symbol,normCompanyLookup([c.symbol,c.name,group].join(' ')));
  }
  const current=members.get([...selected][0]);
  groups=[...byIndustry].sort(([a,x],[b,y])=>Number(b===current)-Number(a===current)||y.length-x.length||a.localeCompare(b,'vi'));
  for(const [,rows] of groups)rows.sort((a,b)=>a.symbol.localeCompare(b.symbol));
  rail.scrollTop=0;grid.scrollTop=0;
 }
 function choices(){
  const options=[['all','Tất cả mã',companies.length],['picked','Đã chọn',selected.size],['watch','Đang theo dõi',companies.filter(c=>watched.has(c.symbol)).length],...groups.map(([name,rows])=>[name,name,rows.length])];
  const offset=rail.scrollTop,focus=rail.contains(document.activeElement);
  rail.innerHTML=options.map(([key,name,count],i)=>{
   const n=i<3?0:groups[i-3][1].filter(c=>selected.has(c.symbol)).length;
   return (i===3?'<small>NHÓM NGÀNH</small>':'')+'<button type="button" data-group="'+esc(key)+'" aria-pressed="'+(key===scope)+'"><span>'+esc(name)+'</span><b>'+(n?n+'/':'')+count+'</b></button>';
  }).join('');
  rail.scrollTop=offset;
  if(focus)rail.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
  mobile.innerHTML=options.map(([key,name,count])=>'<option value="'+esc(key)+'">'+esc(name)+' ('+count+')</option>').join('');
  mobile.value=scope;
 }
 function symbols(reset=false){
  const q=normCompanyLookup(search.value),tokens=q.split(' ');
  const asCodes=tokens.length>0&&tokens.every(x=>/^[a-z0-9]{3}$/.test(x))&&tokens.some(x=>members.has(x.toUpperCase()));
  const aliases={bank:'ngan hang',nh:'ngan hang',bds:'bat dong san',ck:'chung khoan',kcn:'khu cong nghiep',cntt:'cong nghe'};
  const query=aliases[q]||q;
  const byGroup=groups.find(([name])=>normCompanyLookup(name)===query);
  visible=companies.filter(c=>{
   if(scope==='picked'&&!selected.has(c.symbol)||scope==='watch'&&!watched.has(c.symbol))return false;
   if(!['all','picked','watch'].includes(scope)&&members.get(c.symbol)!==scope)return false;
   if(byGroup)return members.get(c.symbol)===byGroup[0];
   return asCodes?tokens.includes(c.symbol.toLowerCase()):query.split(' ').every(t=>lookup.get(c.symbol).includes(t));
  });
  const hits=new Set(visible.map(c=>c.symbol));
  const old=grid.scrollTop;
  grid.innerHTML=groups.map(([name,rows],i)=>{
   const found=rows.filter(c=>hits.has(c.symbol));
   if(!found.length)return '';
   return '<section><div class="fq-group"><strong>'+esc(name)+'</strong><span>'+found.length+' mã</span><button type="button" data-pick="'+i+'">'+(found.every(c=>selected.has(c.symbol))?'Bỏ nhóm':'Chọn nhóm')+'</button></div><div class="fq-codes">'+found.map(c=>tick(c.symbol,c.name,selected.has(c.symbol))).join('')+'</div></section>';
  }).join('')||'<div class="fq-empty">'+(q?'Không tìm thấy mã phù hợp.':scope==='picked'?'Chưa chọn mã nào.':scope==='watch'?'Chưa có mã theo dõi trong danh sách này.':'Chưa có dữ liệu.')+'<button type="button" data-back="all">Xem tất cả mã</button></div>';
  grid.scrollTop=reset?0:old;
  $('fq-all').textContent=(q||scope!=='all'?'Chọn '+visible.length+' mã':'Chọn tất cả');
  $('fq-all').disabled=!visible.length||visible.every(c=>selected.has(c.symbol));
  $('fq-clear').disabled=!selected.size;
  $('fq-total').textContent='Đã chọn '+selected.size+' mã';
  $('fq-total').setAttribute('aria-pressed',String(scope==='picked'));
  $('fq-preview').innerHTML=[...selected].slice(0,5).map(code=>'<button type="button" data-remove="'+esc(code)+'" aria-label="Bỏ '+esc(code)+'">'+esc(code)+' ×</button>').join('')+(selected.size>5?'<button type="button" data-more="yes">+'+(selected.size-5)+'</button>':'');
  choices();summary();
 }
 function filterBy(key){scope=key;if(key==='all'||key==='picked')rail.scrollTop=0;search.value='';symbols(true);}
 rail.onclick=e=>{const b=e.target.closest('[data-group]');if(b)filterBy(b.dataset.group);};
 mobile.onchange=()=>filterBy(mobile.value);
 $('fq-total').onclick=()=>filterBy(scope==='picked'?'all':'picked');
 $('fq-preview').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.more)return filterBy('picked');
  selected.delete(b.dataset.remove);symbols();
 };
 grid.onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.back)return filterBy('all');
  const codes=visible.filter(c=>members.get(c.symbol)===groups[Number(b.dataset.pick)][0]).map(c=>c.symbol);
  const remove=codes.every(k=>selected.has(k));
  for(const k of codes)remove?selected.delete(k):selected.add(k);
  symbols();
  grid.querySelector('[data-pick="'+b.dataset.pick+'"]')?.focus({preventScroll:true});
 };
 function dates(reset){
  const quarter=mode==='quarter',data=quarter?bundle.quarterly:bundle;
  const available=sorted((data?.sections||[]).filter(s=>reports.includes(s.id)).flatMap(s=>s.periods));
  const limit=quarter?40:10;
  if(reset)periods=new Set(available.slice(quarter?-4:-3));
  $('fq-recent').textContent=quarter?'4 quý gần nhất':'3 năm gần nhất';
  $('fq-year').disabled=!quarter;
  $('fq-quarter').disabled=quarter;
  $('fq-periods').innerHTML=available.reverse().map(p=>tick(p,label(p),periods.has(p))).join('')||'<small>Chưa có kỳ phù hợp.</small>';
  $('fq-info').textContent='Kỳ theo '+bundle.symbol+' · Tối đa '+limit+(quarter?' quý':' năm')+'. Nội dung: '+reports.map(id=>names[id]||id).join(', ')+'. Mỗi mã một tệp Excel. Kỳ thiếu ở bất kỳ báo cáo đã chọn nào sẽ được bỏ qua và thông báo.';
  summary();
 }
 open.onclick=()=>{
  if(!state.data||!state.reports.length||state.loading){$('download-status').textContent='Vui lòng chọn doanh nghiệp và nội dung báo cáo trước.';return;}
  pricing=false;$('fq-batch-title').textContent='Tải báo cáo tài chính';
  $('fq-fin').hidden=false;$('fq-price').hidden=true;
  bundle=state.bundle;fallback=state.fallback;companies=state.companies;
  mode=state.mode;reports=[...state.reports];selected=new Set([bundle.symbol]);periods=new Set(state.years);
  prepareList();symbols();dates(false);dialog.showModal();dialog.scrollTop=0;
 };
 search.oninput=()=>symbols(true);
 $('fq-all').onclick=()=>{visible.forEach(c=>selected.add(c.symbol));symbols();};
 $('fq-clear').onclick=()=>{selected.clear();symbols();};
 $('fq-symbols').onchange=({target:t})=>{if(t.checked)selected.add(t.value);else selected.delete(t.value);symbols();
  grid.querySelector('input[value="'+t.value+'"]')?.focus({preventScroll:true});};
 $('fq-periods').onchange=({target:t})=>{
  const p=mode==='year'?Number(t.value):t.value;
  if(t.checked&&periods.size>=(mode==='year'?10:40)){t.checked=false;result.textContent='Đã đạt giới hạn kỳ. Hãy bỏ bớt một kỳ.';return;}
  if(t.checked)periods.add(p);else periods.delete(p);summary();
 };
 $('fq-year').onclick=()=>{mode='year';dates(true);};
 $('fq-quarter').onclick=()=>{mode='quarter';dates(true);};
 $('fq-recent').onclick=()=>dates(true);
 $('fq-reset').onclick=()=>{periods.clear();dates(false);};
 function close(){if(job)job.abort();else dialog.close();}
 $('fq-close').onclick=close;
 dialog.oncancel=e=>{e.preventDefault();close();};
 save.onclick=async()=>{
  if(job||!selected.size||save.disabled)return;
  if(pricing)return prices();
  if(!periods.size)return;
  job=new AbortController();
  const signal=job.signal,queue=[...selected],years=sorted([...periods]),files=[],notes=[];
  let done=0;
  dialog.querySelector('fieldset').disabled=true;
  save.disabled=true;$('fq-close').textContent='Hủy tải';
  result.textContent='Đang chuẩn bị…';
  async function worker(){
   while(queue.length&&!signal.aborted){
    const code=queue.shift();
    try{
     let data=bundle,stored=fallback;
     if(code!==bundle.symbol){
      stored=false;
      try{data=checkData(await json(liveUrl(code+'.json'),signal),code);}
      catch{
       if(signal.aborted)return;
       stored=true;
       data=checkData(BOOT.datasets?.[code]?structuredClone(BOOT.datasets[code]):await json(DATA_BASE+code+'.json',signal),code);
      }
     }
     if(signal.aborted)return;
     if(mode==='quarter')data=data.quarterly;
     const valid=years.filter(p=>reports.every(id=>data?.sections.some(s=>s.id===id&&s.periods.includes(p))));
     if(!valid.length){notes.push(code+' — không có kỳ đủ báo cáo.');continue;}
     const bytes=FinancialXlsx.workbook(data,valid,reports);
     files.push([code+'_BCTC_'+valid[0]+(valid.length>1?'_'+valid.at(-1):'')+'.xlsx',bytes]);
     if(stored)notes.push(code+' — dùng bản đã lưu.');
     if(valid.length<years.length)notes.push(code+' — thiếu '+years.filter(p=>!valid.includes(p)).map(label).join(', '));
    }catch{if(!signal.aborted)notes.push(code+' — tải hoặc tạo Excel thất bại.');}
    finally{result.textContent='Đã xử lý '+(++done)+'/'+selected.size+' mã';}
   }
  }
  try{
   await Promise.all(Array.from({length:Math.min(4,queue.length)},worker));
   if(signal.aborted){result.textContent='Đã hủy tải.';return;}
   if(files.length){
    files.sort(([a],[b])=>a.localeCompare(b));
    const multi=selected.size>1;
    const bytes=multi?FinancialXlsx.zip(files):files[0][1];
    const url=URL.createObjectURL(new Blob([bytes],{type:multi?'application/zip':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const link=document.createElement('a');link.href=url;link.download=multi?'FinQuery_BCTC_'+files.length+'_ma.zip':files[0][0];
    dialog.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
   }
   result.textContent=['Đã tạo '+files.length+'/'+selected.size+' tệp Excel.',...notes].join('\n');
  }catch{result.textContent='Không tạo được tệp. Hãy thử lại với ít mã hơn.';}
  finally{job=null;dialog.querySelector('fieldset').disabled=false;save.disabled=false;$('fq-close').textContent='✕';}
 };
}
setupBatchExport();
function download(){if(!state.data||!state.years.length||!state.reports.length)return;try{if(state.years.length>exportLimit())throw Error('Một tệp Excel chỉ hỗ trợ tối đa '+exportLimitText());const bytes=FinancialXlsx.workbook(state.data,state.years,state.reports);const blob=new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});const link=document.createElement('a'),url=URL.createObjectURL(blob);link.href=url;link.download=`${state.data.symbol}_BCTC_${state.years.join('_')}.xlsx`;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);$('download-status').textContent='Đã tạo file Excel.';}catch(e){error(e.message);}}
$('company-logo')?.addEventListener('load',()=>{const f=$('company-logo-fallback');if(f)f.hidden=true;});
$('company-logo')?.addEventListener('error',e=>{const img=e.currentTarget,stage=Number(img.dataset.logoStage||0);if(stage===0&&img.dataset.logoAlt){img.dataset.logoStage='1';img.src=img.dataset.logoAlt;return;}if(stage===1&&img.dataset.logoAlt2){img.dataset.logoStage='2';img.src=img.dataset.logoAlt2;return;}if(stage<=2&&img.dataset.logoPlaceholder){img.dataset.logoStage='3';img.src=img.dataset.logoPlaceholder;return;}img.hidden=true;const f=$('company-logo-fallback');if(f)f.hidden=false;});
$('company-form').addEventListener('submit',e=>{e.preventDefault();loadCompany($('ticker').value);});$('ticker').addEventListener('change',()=>loadCompany($('ticker').value));$('quick-tickers')?.addEventListener('click',e=>{const b=e.target.closest('button[data-symbol]');if(b)loadCompany(b.dataset.symbol);});
$('year-options').addEventListener('change',e=>{const p=state.mode==='quarter'?e.target.value:Number(e.target.value);if(e.target.checked&&state.years.length>=exportLimit()){
  e.target.checked=false;
  $('download-status').textContent='Bạn có thể chọn tối đa '+exportLimitText()+' cho một tệp Excel.';
  return;
 }
 state.years=e.target.checked?sorted([...state.years,p]):state.years.filter(v=>v!==p);renderPreview();});
$('report-options').addEventListener('change',e=>{const r=e.target.value;state.reports=e.target.checked?[...state.reports,r]:state.reports.filter(v=>v!==r);update();});
$('all-years').addEventListener('click',()=>{state.years=eligible().slice(-exportLimit());update();});$('recent-years').addEventListener('click',()=>{state.years=eligible().slice(state.mode==='quarter'?-4:-3);update();});$('latest-period').addEventListener('click',()=>{state.years=eligible().slice(-1);update();});$('clear-years').addEventListener('click',()=>{state.years=[];update();});
$('refresh-data').addEventListener('click',()=>loadCompany($('ticker').value));document.querySelectorAll('input[name="period-type"]').forEach(r=>r.addEventListener('change',()=>setMode(r.value)));
$('report-tabs').addEventListener('click',e=>{const b=e.target.closest('button[data-report]');if(b){state.active=b.dataset.report;renderPreview();}});
$('chart-metric').addEventListener('change',e=>{state.chartMetric=e.target.value;const overview=FinancialDashboard.render(state.data,state.years,state.chartMetric,state.overviewPeriod,state.overviewCompare);state.chartMetric=overview.metric;state.overviewPeriod=overview.focus;state.overviewCompare=overview.compare;});
$('overview-focus-period').addEventListener('change',e=>{state.overviewPeriod=e.target.value;const overview=FinancialDashboard.render(state.data,state.years,state.chartMetric,state.overviewPeriod,state.overviewCompare);state.chartMetric=overview.metric;state.overviewPeriod=overview.focus;state.overviewCompare=overview.compare;});
$('overview-compare-period').addEventListener('change',e=>{state.overviewCompare=e.target.value;const overview=FinancialDashboard.render(state.data,state.years,state.chartMetric,state.overviewPeriod,state.overviewCompare);state.chartMetric=overview.metric;state.overviewPeriod=overview.focus;state.overviewCompare=overview.compare;});
for(const event of ['pointerover','focusin'])$('trend-chart').addEventListener(event,e=>{const point=e.target.closest('[data-tooltip]');if(point)$('trend-chart').querySelector('.chart-readout').textContent=point.dataset.tooltip;});
$('copyright-year').textContent=new Date().getFullYear();
$('report-tabs').addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;const ids=state.data?.sections.filter(s=>state.reports.includes(s.id)).map(s=>s.id)||[];if(!ids.length)return;e.preventDefault();state.active=ids[(ids.indexOf(state.active)+(e.key==='ArrowRight'?1:ids.length-1))%ids.length];renderPreview();$('tab-'+state.active)?.focus();});$('download').addEventListener('click',download);
function companyOptions(){ $('company-options').innerHTML=state.companies.map(c=>`<option value="${esc(c.symbol)}">${esc(c.name)}</option>`).join(''); }
function normCompanyLookup(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
function resolveCompanySymbol(value){
 const raw=String(value||'').trim();if(!raw)return'';
 const upper=raw.toUpperCase(),exact=state.companies.find(c=>c.symbol===upper||String(c.name||'').toLowerCase()===raw.toLowerCase());if(exact)return exact.symbol;
 const tokens=upper.match(/(^|[^A-Z0-9])([A-Z]{3})(?=[^A-Z0-9]|$)/g)||[];
 for(const token of tokens){const symbol=token.replace(/[^A-Z]/g,'');const hit=state.companies.find(c=>c.symbol===symbol);if(hit)return hit.symbol;}
 const normalized=normCompanyLookup(raw);
 const byName=state.companies.find(c=>{const name=normCompanyLookup(c.name||'');return name.length>=6&&normalized.includes(name);});
 return byName?.symbol||'';
}
function reportContextRaw(){if(!state.bundle&&!state.data)return null;return{symbol:state.bundle?.symbol||state.data?.symbol,name:state.bundle?.name||state.data?.name||'',mode:state.mode,updatedAt:state.data?.updatedAt||state.bundle?.updatedAt||null,selectedPeriods:[...state.years],data:state.data,annual:state.bundle||null,quarterly:state.bundle?.quarterly||null};}
window.FinancialReportContext={
 raw:reportContextRaw,
 companies(){return state.companies.map(c=>({symbol:c.symbol,name:c.name,exchange:c.exchange||'HOSE'}));},
 resolveSymbol:resolveCompanySymbol,
 async select(value){
  const symbol=resolveCompanySymbol(value)||String(value||'').trim().toUpperCase();if(!symbol)return null;
  const current=reportContextRaw();if(current?.symbol===symbol)return current;
  await loadCompany(symbol);return reportContextRaw();
 }
};
async function init(){
 try{state.companies=BOOT.companies||await json(DATA_BASE+'companies.json',null);companyOptions();$('company-description').textContent='100 doanh nghiệp thuộc VN100.';}catch{error('Chưa tải được danh sách VN100. Vui lòng tải lại trang.');return;}
 loadTodayWatch();document.addEventListener('finquery:market-bundle',loadTodayWatch);setInterval(()=>{if(!document.hidden)loadTodayWatch();},300000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)loadTodayWatch();});window.addEventListener('online',loadTodayWatch);
 // Membership updates do not block a company request, and a failed manifest
 // never disables live financial data fetching.
 json(liveUrl('companies.json'),null,6000).then(list=>{if(Array.isArray(list)&&new Set(list.map(c=>c.symbol)).size===100){state.companies=list;companyOptions();}}).catch(()=>{});
 await loadCompany(new URLSearchParams(location.search).get('symbol')||'MBB');registerTools();
}
function registerTools(){const context=document.modelContext;if(!context?.registerTool)return;const life=new AbortController();context.registerTool({name:'select_financial_report',title:'Chọn báo cáo tài chính',description:'Chọn doanh nghiệp VN100, năm hoặc quý có dữ liệu và cập nhật bảng xem trước.',inputSchema:{type:'object',properties:{symbol:{type:'string'},mode:{type:'string',enum:['year','quarter']},periods:{type:'array',items:{type:['string','integer']},minItems:1}},required:['symbol'],additionalProperties:false},annotations:{readOnlyHint:false,untrustedContentHint:true},async execute(input){if(!input||typeof input.symbol!=='string')throw Error('Mã không hợp lệ');await loadCompany(input.symbol);if(!state.bundle)throw Error('Chưa có báo cáo');if(input.mode)setMode(input.mode);if(input.periods){if(!Array.isArray(input.periods)||!input.periods.length||input.periods.some(p=>!eligible().includes(p)))throw Error('Kỳ không có dữ liệu');if(input.periods.length>exportLimit())throw Error('Chỉ được chọn tối đa '+exportLimitText());state.years=sorted(input.periods);update();}return{symbol:state.bundle.symbol,mode:state.mode,periods:state.years,reports:state.reports};}},{signal:life.signal});window.addEventListener('pagehide',()=>life.abort(),{once:true});}
init();
})();


