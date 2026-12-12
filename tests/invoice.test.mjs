import assert from 'node:assert/strict';
import test from 'node:test';
import { amount, dateValue, fromText, reconcile, searchDocuments, validate } from '../src/invoice.mjs';
import { newDocument, revise } from '../src/workspace.mjs';

const sample = fromText([
  'Invoice Number: INV-2408', 'Invoice Date: 2026-12-02', 'Supplier: Acorn Trading', 'Customer: Elm Studio',
  'Currency: GBP', 'Description | Quantity | Unit Price | Amount', 'Shipping | 2 | 30.00 | 60.00',
  'Subtotal: 60.00', 'Tax: 12.00', 'Total: 72.00',
].join('\n'));
test('recognizes complete labels without confusing subtotal and invoice total', () => {
  assert.equal(sample.total, 72);
  assert.equal(sample.subtotal, 60);
  assert.deepEqual(sample.items, [{ description: 'Shipping', quantity: 2, unitPrice: 30, amount: 60 }]);
  assert.equal(validate(sample).length, 0);
});
test('handles European and US numbers without guessing an OCR typo', () => {
  assert.equal(amount('€1.234,56'), 1234.56);
  assert.equal(amount('USD 1,234.56'), 1234.56);
  assert.equal(amount('(15.00)'), -15);
  assert.equal(amount('15.OO'), null);
});
test('keeps uncertain fields null and refuses ambiguous or impossible dates', () => {
  assert.equal(dateValue('02/03/2026'), null);
  assert.equal(dateValue('2026-02-30'), null);
  assert.equal(dateValue('13/03/2026'), '2026-03-13');
  assert.equal(fromText('Total: $215.01').tax, null);
  assert.equal(fromText('Total: $215.01').currency, null);
});
test('flags inconsistent invoice arithmetic', () => {
  const issues = validate({ ...sample, subtotal: 70, total: 88 });
  assert.ok(issues.some(issue => issue.field === 'items'));
  assert.ok(issues.some(issue => issue.field === 'total'));
});
test('cross-checks spreadsheets, flags copies, and identifies disagreement', () => {
  const results = reconcile([
    { id: 'pdf', name: 'one.pdf', kind: 'PDF', status: 'validated', invoices: [sample] },
    { id: 'sheet', name: 'ledger.xlsx', kind: 'Spreadsheet', status: 'validated', invoices: [sample] },
    { id: 'copy', name: 'copy.pdf', kind: 'PDF', status: 'validated', invoices: [sample] },
    { id: 'conflict', name: 'conflict.pdf', kind: 'PDF', status: 'validated', invoices: [{ ...sample, total: 80 }] },
  ]);
  assert.deepEqual(results[0].matches.map(match => match.type), ['Cross-checked', 'Duplicate', 'Conflict']);
  assert.equal(results[0].status, 'review');
});
test('concept search finds delivery-related items by synonym', () => {
  const records = [{ name: 'invoice.pdf', invoices: [sample] }];
  assert.equal(searchDocuments(records, 'freight', 'keyword').length, 0);
  assert.equal(searchDocuments(records, 'freight', 'semantic').length, 1);
});
test('manual correction records evidence, keeps history and checks revisions', () => {
  const record = { ...newDocument('invoice.pdf', 20), invoices: [sample], status: 'validated' };
  const amended = revise(record, 0, { total: '70.00' }, 0);
  assert.equal(amended.revision, 1);
  assert.equal(amended.invoices[0].evidence.total, 'Manual correction');
  assert.match(amended.history.at(-1).action, /Corrected total/);
  assert.throws(() => revise(amended, 0, { total: '9' }, 0), /changed/);
});

import { fromSheet } from '../src/invoice.mjs';
import { transitioned } from '../src/workspace.mjs';

test('zero tax, month-first dates, and a buyer on the following line', () => {
  const record = fromText('Invoice # A-1\nDate: April 7, 2026\nBill to:\nCedar Ltd\nTax 0\nTotal 9');
  assert.equal(record.tax, 0);
  assert.equal(record.total, 9);
  assert.equal(record.customer, 'Cedar Ltd');
  assert.equal(record.date, '2026-04-07');
});
test('ambiguous totals and malformed numbers are not silently accepted', () => {
  assert.equal(fromText('Total: 26\nGrand total: 29').total, null);
  assert.equal(amount('20 12'), null);
  assert.equal(amount('(-12.00)'), null);
});
test('same invoice ID across vendors stays distinct, same-vendor repeated rows get reviewed', () => {
  const invoices = fromSheet([['Invoice No','Supplier','Total'],['12','A',100],['12','B',234],['12','B',234]],'Ledger');
  assert.deepEqual(invoices.map(row=>row.total), [100,234,234]);
  const [doc] = reconcile([{ id:'book', name:'book.xls', invoices, status:'validated' }]);
  assert.deepEqual(doc.issues.filter(i=>i.type==='duplicate').map(i=>i.index),[1,2]);
});
test('item corrections persist validation errors and can clear them', () => {
  const record = transitioned(newDocument('a.pdf',50), { invoices:[sample] }, 'Extracted');
  const changed = revise(record,0,{items:[{...sample.items[0], quantity:'4'}]},record.revision);
  assert.equal(changed.status,'review');
  assert.equal(changed.validationErrors[0].field,'items');
  const corrected = revise(changed,0,{items:sample.items},changed.revision);
  assert.equal(corrected.status,'validated');
  assert.equal(corrected.validationErrors.length,0);
});

test('semantic ranking prefers exact terms, then related contexts, without including unrelated expenses', () => {
  const docs = ['Logistics','Petrol','Freight','Courier'].map(name => ({name}));
  assert.deepEqual(searchDocuments(docs,'freight','semantic').map(doc=>doc.name),['Freight','Logistics','Courier']);
  assert.deepEqual(searchDocuments(docs,'diesel','semantic').map(doc=>doc.name),['Petrol']);
  assert.equal(searchDocuments([{name:'record',invoices:[sample]}],'null').length,0);
});

test('refreshing an old sample clears derived data and preserves queued status until extraction', () => {
  const original = { ...newDocument('register.xlsx', 25, true), invoices: [sample], status: 'validated' };
  const refresh = transitioned(original, { status:'queued', progress:0, invoices:[] }, 'Refresh sample extraction');
  assert.equal(refresh.status,'queued');
  assert.deepEqual(refresh.invoices,[]);
  const next = transitioned(refresh, { status:'processing' }, 'Processing started');
  assert.equal(next.status,'processing');
  assert.equal(transitioned(next, { invoices:[sample] }, 'Extraction finished').status,'validated');
});
