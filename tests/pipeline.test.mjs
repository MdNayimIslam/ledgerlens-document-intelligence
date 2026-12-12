import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { runtime, closeOCR } from '../server/runtime.mjs';
import { cases } from '../scripts/fixtures.mjs';
import { processDocument } from '../src/processing.mjs';
import { fieldKeys } from '../src/invoice.mjs';

after(closeOCR);
const fixtures = await cases();
for (const f of fixtures) {
  test('pipeline • ' + f.name, {timeout:60000}, async () => {
    const run = () => processDocument(f.name, new Uint8Array(f.bytes), runtime);
    if (!f.expected) return assert.rejects(run, /file contents/);
    const result = await run();
    assert.equal(result.invoices.length, f.expected.length);
    if (/scan|photo/.test(f.name)) {
      assert.equal(result.ocrPages, 1);
      assert.ok(result.invoices[0].ocrConfidence >= 0 && result.invoices[0].ocrConfidence <= 100);
    }
    if (/harbour|october-register/.test(f.name)) assert.equal(result.units, 2);
    for (const [i, truth] of f.expected.entries()) {
      for (const field of fieldKeys) assert.equal(result.invoices[i][field], truth[field], field);
      assert.deepEqual(result.invoices[i].items, truth.items);
    }
  });
}

test('native date cells and numeric entries in Excel', async () => {
  const wb = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([['Invoice No', 'Invoice Date', 'Total'], ['X-9',new Date(2026, 1, 4), 1111.25]],{cellDates:true});
  XLSX.utils.book_append_sheet(wb,sheet,'March');
  const result = await processDocument('dates.xlsx', new Uint8Array(XLSX.write(wb,{bookType:'xlsx',type:'array'})), runtime);
  assert.equal(result.invoices[0].date,'2026-02-04');
  assert.equal(result.invoices[0].total,1111.25);
});
