import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runtime, closeOCR } from '../server/runtime.mjs';
import { processDocument } from '../src/processing.mjs';
import { fromSheet, fromText, searchDocuments, validate } from '../src/invoice.mjs';
import { newDocument, transitioned, revise } from '../src/workspace.mjs';

after(closeOCR);
async function load(name) {
  const bytes = await readFile(new URL('./fixtures/' + name, import.meta.url));
  const result = await processDocument(name, new Uint8Array(bytes), runtime);
  return transitioned(newDocument(name, bytes.length), result, 'Extracted');
}

test('an archive stamp must not hide a scanned invoice', async () => {
  const doc = await load('scan-with-stamp.pdf');
  assert.equal(doc.ocrPages, 1);
  assert.match(doc.text, /Invoice archive reference generated automatically/);
  const [invoice] = doc.invoices;
  assert.equal(invoice.number,'INV-1053');
  assert.equal(invoice.total,231);
  assert.equal(invoice.items.length,1);
  assert.deepEqual(doc.issues ?? doc.validationErrors, []);
});

test('invoice lookup rejects prefix collisions in both modes and still finds both exact files', async () => {
  const docs = await Promise.all(['short.pdf','long.pdf','same-number-different-value.pdf'].map(load));
  for (const mode of ['keyword','semantic']) {
    assert.deepEqual(searchDocuments(docs, 'nx-10', mode), [docs[0],docs[2]]);
    assert.deepEqual(searchDocuments(docs, 'NX-100', mode), [docs[1]]);
    assert.deepEqual(searchDocuments(docs, 'NX-1', mode), []);
  }
});

test('Service Units Price Total tables survive extraction from the original PDF', async () => {
  const doc = await load('service.pdf');
  assert.deepEqual(doc.invoices[0].items,[{description:'Service plan',quantity:2,unitPrice:600,amount:1200}]);
  assert.equal(doc.status,'validated');
  assert.equal(doc.ocrPages,0);
  assert.equal(fromText('Service | Units | Price | Total\nRental | 2 | 20 | 40').items.length,1);
});

test('identical CSV rows retain both items, flag exact rows and allow an audited resolution', async () => {
  const doc = await load('repeat.csv');
  const invoice=doc.invoices[0];
  assert.equal(invoice.items.length,2);
  const issue = doc.validationErrors.find(i=>i.type==='duplicate');
  assert.match(issue?.message ?? '', /rows 2 and 3/);
  assert.ok(doc.validationErrors.some(i=>i.type==='calculation'));
  const fixed=revise(doc,0,{items:invoice.items.slice(0,1),confirmUncertain:true},doc.revision);
  assert.equal(fixed.status,'validated');
  assert.match(fixed.history.at(-1).action,/Verified/);
});

test('separate items on the same invoice do not trigger a duplicate warning', () => {
  const [invoice]=fromSheet([['Invoice','Supplier','Total','Description','Qty','Price','Amount'],
    ['009','ABC',250,'Fee',1,50,50],['009','ABC',250,'Days',2,100,200]],'data',5);
  assert.equal(invoice.items.length,2);
  assert.ok(!validate(invoice).some(i=>i.type==='duplicate'));
});

test('a repeat that balances still requires a deliberate check and can be retained', () => {
  const row=['R-42','2026-12-12','River','Sky',100,0,100,'USD','Chair',1,50,50];
  const invoices=fromSheet([['Invoice','Date','Supplier','Customer','Subtotal','Tax','Total','Currency','Item','Qty','Rate','Amount'],row,row],'Orders',7);
  const d=transitioned(newDocument('items.xlsx',103),{invoices},'Extracted');
  assert.equal(d.validationErrors.length,1);
  assert.match(d.validationErrors[0].message,/rows 9 and 10/);
  const confirmed=revise(d,0,{confirmUncertain:true},d.revision);
  assert.equal(confirmed.status,'validated');
  assert.equal(confirmed.invoices[0].items.length,2);
});

test('ISO date keyword filtering remains available alongside exact identifiers',async()=>{
  const doc=await load('short.pdf');
  assert.deepEqual(searchDocuments([doc],'2026-12-12'),[doc]);
});
