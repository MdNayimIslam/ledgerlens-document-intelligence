import test from 'node:test';
import assert from 'node:assert/strict';
import {overview,libraryRows,paginate,pageExcerpt,locateInvoice,nextIssue} from '../src/library.mjs';

const records=[
  {name:'z2',kind:'PDF',status:'review',invoices:[{number:'X-2',currency:'USD',total:90}]},
  {name:'z10',kind:'Image',status:'validated',invoices:[{number:'X-10',currency:'USD',total:190}]},
  {name:'b',kind:'Spreadsheet',status:'validated',invoices:[{currency:'GBP',total:600}]},
  {name:'a',kind:'PDF',status:'failed',invoices:[]},
  {name:'q',kind:'PDF',status:'queued',invoices:[]},
  {name:'p',kind:'PDF',status:'processing',invoices:[]},
];
const names=rows=>rows.map(r=>r.name);

test('overview groups queued and processing files without inflating finished counts',()=>{
  assert.deepEqual(overview(records),{all:6,active:2,review:1,failed:1,validated:2});
  assert.equal(overview([]).all,0);
  assert.deepEqual(names(libraryRows(records,{status:'active'})),['q','p']);
});
test('format and review filters intersect and preserve incoming search ranking',()=>{
  assert.deepEqual(names(libraryRows(records,{status:'review',kind:'PDF'})),['z2']);
  assert.deepEqual(libraryRows(records,{status:'failed',kind:'Image'}),[]);
  assert.deepEqual(names(libraryRows(records,{kind:'PDF'})),['z2','a','q','p']);
});
test('currency groups sort internally while missing or multiple totals stay last',()=>{
  const extra={name:'multi',invoices:[{},{}]};
  const rows=[extra,...records];
  assert.deepEqual(names(libraryRows(rows,{sort:'total',descending:true})),['b','z10','z2','multi','a','q','p']);
  assert.deepEqual(names(libraryRows(rows,{sort:'total'})).slice(0,3),['b','z2','z10']);
  assert.equal(rows[0],extra);
});
test('invoice IDs sort naturally without putting unparsed documents first',()=>{
  assert.deepEqual(names(libraryRows([...records].reverse(),{sort:'number'})).slice(0,2),['z2','z10']);
});
test('paging 1001 documents clamps invalid pages and preserves the last item',()=>{
  const rows=Array.from({length:1001},(_,i)=>i+1);
  const end=paginate(rows,55);
  assert.equal(end.pages,51);
  assert.deepEqual(end.visible,[1001]);
  assert.equal(paginate(rows,0).visible.length,20);
  assert.equal(paginate([],9).current,1);
});
test('exact lookup handles a thousand invoices and refuses ambiguous IDs',()=>{
  const batch=Array.from({length:1000},(_,i)=>({number:'LL-'+(i+1)}));
  assert.equal(locateInvoice(batch,' ll-1000 '),999);
  assert.equal(locateInvoice(batch,'LL-'),-1);
  assert.equal(locateInvoice([...batch,batch[0]],'LL-1'),-1);
});
test('flagged navigation deduplicates issues and wraps once',()=>{
  const flags=[{index:88},{index:2},{index:2}];
  assert.equal(nextIssue(flags,2),88);
  assert.equal(nextIssue(flags,88),2);
  assert.equal(nextIssue([{index:2}],2),null);
});
test('source text excerpt is limited to the selected page',()=>{
  const text='Page 1\nAlpha\n\nPage 2\nBeta\n\nPage 3\nGamma';
  assert.equal(pageExcerpt(text,2),'Page 2\nBeta');
  assert.equal(pageExcerpt(text,3),'Page 3\nGamma');
  assert.equal(pageExcerpt(text,4),'');
});
