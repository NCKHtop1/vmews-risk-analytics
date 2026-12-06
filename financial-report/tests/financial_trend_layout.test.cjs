'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ROOT=path.resolve(__dirname,'..');
const dash=require(path.join(ROOT,'frontend/dashboard.js'));
const css=fs.readFileSync(path.join(ROOT,'frontend/responsive-system.css'),'utf8');
const app=fs.readFileSync(path.join(ROOT,'frontend/app.js'),'utf8');

test('sparse selected quarters never make adjacent timeline labels overlap',()=>{
 const quarters=['2024-Q2','2024-Q3','2024-Q4','2026-Q1','2026-Q2','2026-Q3'];
 const g=dash.geometry(quarters.map((period,i)=>({period,value:1_000_000+i*100_000})));
 const ticks=dash.periodTicks(g.points);
 assert.equal(ticks[0].period,quarters[0]);
 assert.equal(ticks.at(-1).period,quarters.at(-1));
 assert.ok(ticks.length>=2&&ticks.length<quarters.length,ticks);
 for(let i=1;i<ticks.length;i++)
  assert.ok(ticks[i].left>=ticks[i-1].right+8,{previous:ticks[i-1],next:ticks[i]});
 assert.equal((g.path.match(/M/g)||[]).length,2,'missing 2025 selection must break the chart line');
});

test('annual trends connect consecutive years but separate missing calendar years',()=>{
 const connected=dash.geometry([2018,2019,2020].map((y,i)=>({period:String(y),value:100+i})));
 assert.equal((connected.path.match(/M/g)||[]).length,1);
 const gap=dash.geometry([{period:'2018',value:100},{period:'2019',value:200},{period:'2021',value:300}]);
 assert.equal((gap.path.match(/M/g)||[]).length,2);
 const explicitMissing=dash.geometry([{period:'2024-Q2',value:100},{period:'2024-Q3',value:null},{period:'2024-Q4',value:300}]);
 assert.equal((explicitMissing.path.match(/M/g)||[]).length,2);
});

test('mobile charts scroll locally, do not overflow the whole document, and hide internal time ticks',()=>{
 assert.match(css,/#trend-chart\{overflow-x:auto;overflow-y:hidden/);
 assert.match(css,/#trend-chart \.trend-svg\{min-width:480px;max-width:none/);
 assert.match(css,/\.trend-axis-tick:not\(\.is-edge\)\{display:none/);
 assert.match(css,/#trend-chart \.chart-readout\{min-height:33px;height:auto/);
 assert.doesNotMatch(css,/(?:html|body)\s*\{[^}]*overflow-x:\s*(?:hidden|clip)/);
});

test('report availability label is concise and contains no speculative download caveat',()=>{
 assert.doesNotMatch(app,/Có thể tải tối đa 10 năm khi nguồn có đủ kỳ/);
 assert.doesNotMatch(app,/Có thể tải tối đa \$\{exportLimitText\(\)\}/);
 assert.match(app,/\$\{state\.data\.symbol\} · \$\{label\(available\[0\]\)\}/);
});
