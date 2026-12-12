import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { amount, fromText, fromSheet, validate, reconcile, correctedInvoice, dateValue, searchDocuments } from '../src/invoice.mjs';
import { newDocument, revise, transitioned } from '../src/workspace.mjs';
import { buildInvoiceGroups } from '../src/processing.mjs';
import { auditWorkbook, comparisons } from '../src/review.mjs';

const text = [
  'Invoice #: INV-92   Date of issue: 2026-05-01',
  'Supplier: River   Bill To: Sea',
  'Due date: 2026-06-15',
  'Currency: EUR',
  'Description   Qty   Unit price   Amount',
  'Shipping   2   50   100',
  'Subtotal: €100',
  'VAT (10%): €10',
  'Total: €110',
].join('\n');
const original = fromText(text);
const document = (name,invoice) => transitioned(newDocument(name,500),{invoices:[invoice]},'Extracted');

test('two column document, tagged VAT and delivery deadline',()=>{
  assert.deepEqual([original.supplier, original.customer, original.total,original.date,original.tax],['River','Sea',110,'2026-05-01',10]);
  assert.deepEqual(validate(original),[]);
});
test('currency contradiction requires review, ambiguous dollars stay unset',()=>{
  const wrong=fromText(text.replace('EUR','USD'));
  assert.equal(wrong.currency,null);
  assert.match(wrong.evidence.currency,/Conflicting/);
  assert.equal(fromText('Total: $4').currency,null);
  assert.equal(fromText('Grand Total: GBP 25.33').currency,'GBP');
  assert.equal(fromText('VAT: £10\nTotal: €110').currency,null);
});
test('amounts reject embedded units and unsupported precision',()=>{
  for(const v of ['1USD9','12£34','12€50',"1'2",1.345,'-($12)','12 USD EUR']) assert.equal(amount(v),null);
  assert.equal(amount("GBP 1'203.90"),1203.90);
  assert.equal(amount('1 250,50 EUR'),1250.50);
});
test('ambiguous labels and missing line items cannot pass',()=>{
  assert.equal(dateValue('1 mayhem 2026'), null);
  assert.equal(fromText('Due date: 2026-05-03\nDelivery date: 2026-05-04\nVendor ID: 1234').date,null);
  assert.equal(fromText('Vendor ID: 1234\nBuyer: N/A').supplier,null);
  assert.equal(fromText('Buyer: N/A').customer,null);
  assert.ok(validate({...original,items:[]}).some(i=>i.field==='items'));
});
test('similar headings are classified locally and OCR substitutions flagged',()=>{
  const inv=fromText(text.replace('Invoice #','Invo1ce Number').replace('Supplier','Merchant name'));
  assert.equal(inv.number,'INV-92');
  assert.equal(inv.supplier,'River');
  assert.ok(validate(inv).some(i=>i.type==='prediction'));
});
test('low-confidence OCR requires a deliberate source verification and preserves the score',()=>{
  const [inv]=buildInvoiceGroups([text],[61]);
  const doc=document('receipt.pdf',inv);
  assert.equal(doc.status,'review');
  const checked=revise(doc,0,{confirmUncertain:true},doc.revision);
  assert.equal(checked.status,'validated');
  assert.equal(checked.invoices[0].ocrConfidence,61);
  assert.match(checked.history.at(-1).action,/Verified/);
});
test('multi-invoice PDF keeps repeated complete pages separate and locates continuations',()=>{
  const invoices=buildInvoiceGroups([text,'Supporting details',text,text.replace('INV-92','INV-93')]);
  assert.deepEqual(invoices.map(i=>[i.source.firstPage,i.source.lastPage]),[[1,2],[3,3],[4,4]]);
  const [doc]=reconcile([{id:'pdf',kind:'PDF',name:'many.pdf',invoices,status:'validated'}]);
  assert.equal(doc.status,'review');
  assert.equal(doc.matches.length,2);
});
test('matching header totals cannot mask substituted items, and reordering is harmless',()=>{
  const a = document('one.pdf',original);
  const b = document('one.xlsx',{...original,items:[{...original.items[0],description:'Paper'}]});
  const matches=comparisons(reconcile([a,b]));
  assert.equal(matches.length,1);
  assert.equal(matches[0].type,'Conflict');
  assert.deepEqual(matches[0].fields,['items']);
  const items=[{description:'Board',quantity:1,unitPrice:40,amount:40},{description:'Paper',quantity:2,unitPrice:30,amount:60}];
  assert.equal(comparisons(reconcile([document('A.xlsx',{...original,items}),document('B.pdf',{...original,items:items.slice().reverse()})]))[0].type,'Cross-checked');
});
test('a register with missing invoice date cannot count as cross-checked',()=>{
  const pair=comparisons(reconcile([document('a.pdf',original),document('b.xlsx',{...original,date:null})]))[0];
  assert.equal(pair.type,'Partial match');
});
test('Excel header aliases and contiguous continuation rows preserve source offset',()=>{
  const [inv]=fromSheet([['Invoice','Supplier','Total','Description','Qty','Price','Amount'],['009','ABC',250,'Fee',1,50,50],['','','','Days',2,100,200]],'data',5);
  assert.equal(inv.number,'009');
  assert.equal(inv.source.row,7);
  assert.equal(inv.items.length,2);
});
test('corrections record before and after values, unsupported keys rejected',()=>{
  const doc=document('a.pdf',original);
  assert.deepEqual(revise(doc,0,{total:100},doc.revision).history.at(-1).changes,[{field:'total',before:110,after:100}]);
  for (const changes of [{total:[]},{confirmUncertain:'yes'},{unknown:1},{total:true}]) assert.throws(()=>correctedInvoice(original,changes));
});
test('invoice ID query stays specific in concept search',()=>{
  const a=document('a.pdf',original),b=document('b.pdf',{...original,number:'INV-113'});
  assert.deepEqual(searchDocuments([a,b],'INV-92','semantic'),[a]);
});
test('Excel audit round trip stores untrusted cells as text and reconciles only once',async()=>{
  const docs=reconcile([document('a.pdf',{...original,supplier:'=TEST()'}),document('b.xlsx',{...original,supplier:'=TEST()',total:116})]);
  const wb=XLSX.read(await auditWorkbook(docs),{type:'array'});
  assert.equal(wb.SheetNames.length,6);
  assert.equal(wb.Sheets.Invoices.D2.v,'=TEST()');
  assert.equal(wb.Sheets.Invoices.D2.f,undefined);
  assert.equal(wb.Sheets.Reconciliation.F2.v,6);
  assert.equal(wb.Sheets.Reconciliation.F3,undefined);
});

test('exact filenames with invoice IDs and digits work in both search modes',()=>{
  const pdf=document('studio-INV-1049.pdf',{...original,number:'INV-1049'});
  const other=document('copy.pdf',pdf.invoices[0]);
  for (const mode of ['keyword','semantic']) {
    assert.deepEqual(searchDocuments([pdf,other],' STUDIO-inv-1049.PDF ',mode),[pdf]);
    assert.deepEqual(searchDocuments([pdf,other],'INV-1049',mode),[pdf,other]);
  }
});

test('examples cannot trigger duplicate or conflict warnings for uploaded records',async()=>{
  const sample={...document('sample.pdf',original),demo:true};
  const register={...document('register.xlsx',{...original,total:115}),demo:true};
  const own=document('sample.pdf',original);
  const docs=reconcile([sample,register,own]);
  assert.equal(docs[2].status,'validated');
  assert.equal(docs[2].matches.length,0);
  assert.deepEqual(comparisons(docs).map(p=>p.type),['Conflict']);
  const wb=XLSX.read(await auditWorkbook(docs),{type:'array'});
  assert.equal(wb.Sheets.Documents.G2.v,'Sample');
  assert.equal(wb.Sheets.Documents.G4.v,'Upload');
  assert.equal(comparisons(reconcile([own,document('real.pdf',original)]))[0].type,'Duplicate');
});
