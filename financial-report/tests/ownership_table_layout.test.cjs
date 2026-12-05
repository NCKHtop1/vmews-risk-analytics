const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../frontend');
const styles=fs.readFileSync(path.join(root,'market.css'),'utf8');
const ui=fs.readFileSync(path.join(root,'ownership-intelligence.js'),'utf8');

test('ownership report disclosures use actual column widths and wrapping',()=>{
 assert.match(styles,/#market-ownership-content \.ownership-table\s*\{[^}]*min-width:1530px/);
 assert.match(styles,/#market-ownership-content \.ownership-table td strong,/);
 assert.match(styles,/overflow-wrap:anywhere/);
 assert.match(ui,/ownership-table-scroll.*tabindex="0"/);
 assert.match(ui,/<colgroup>/);
 assert.match(ui,/width:300px/);
 assert.match(ui,/width:285px/);
});
