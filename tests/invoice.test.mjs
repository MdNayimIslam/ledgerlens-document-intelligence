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
