import { mkdir, writeFile } from 'node:fs/promises';
import { cases, largeDigitalPdf } from './fixtures.mjs';
import { runtime, closeOCR } from '../server/runtime.mjs';
import { processDocument } from '../src/processing.mjs';
import { fieldKeys, reconcile } from '../src/invoice.mjs';

const observations = [];
const results = [];
const dataset = await cases();
const start = performance.now();
try {
  for (const [index, item] of dataset.entries()) {
    console.error('Measuring ' + item.name);
    const began = performance.now();
    try {
      const output = await processDocument(item.name, new Uint8Array(item.bytes), runtime);
      const incorrectFields = [];
      let fieldsCompared = 0;
      let correct = 0;
      for (const [position, expected] of (item.expected ?? []).entries()) {
        for (const field of fieldKeys) {
          fieldsCompared += 1;
          const received = output.invoices[position]?.[field];
          if (received === expected[field]) correct += 1;
          else incorrectFields.push({ invoice: position, field, expected: expected[field], received });
        }
      }
      const exactItems = (item.expected ?? []).filter((truth, i) =>
        JSON.stringify(output.invoices[i]?.items) === JSON.stringify(truth.items)).length;
      observations.push({ exactItems, file: item.name, expectedOutcome: item.expected ? 'processed' : 'failed', outcome: 'processed', ms: Math.round(performance.now() - began), units: output.units, ocrPages: output.ocrPages, fieldsCompared, correct, incorrectFields, invoiceCount: output.invoices.length });
      results.push({ ...output, id: String(index), name: item.name, status: 'validated' });
    } catch (error) {
      const exactItems = (item.expected ?? []).filter((truth, i) =>
        JSON.stringify(output.invoices[i]?.items) === JSON.stringify(truth.items)).length;
      observations.push({ exactItems, file: item.name, expectedOutcome: item.expected ? 'processed' : 'failed', outcome: 'failed', ms: Math.round(performance.now() - began), error: error.message, fieldsCompared: (item.expected?.length ?? 0) * fieldKeys.length, correct: 0 });
    }
  }
} finally { await closeOCR(); }

const successful = observations.filter(item => item.outcome === 'processed');
const ranked = successful.map(item => item.ms).sort((a, b) => a - b);
const testedFields = observations.reduce((sum, item) => sum + item.fieldsCompared, 0);
const correctFields = observations.reduce((sum, item) => sum + item.correct, 0);
const summary = {
  inputDocuments: observations.length,
  successful: successful.length,
  unsuccessful: observations.length - successful.length,
  expectedOutcomeMatches: observations.filter(item => item.outcome === item.expectedOutcome).length,
  extractionAccuracy: +(correctFields / testedFields * 100).toFixed(2),
  exactItemLists: observations.reduce((sum, item) => sum + (item.exactItems ?? 0), 0),
  expectedItemLists: dataset.reduce((sum, item) => sum + (item.expected?.length ?? 0), 0),
  correctFields,
  testedFields,
  documentSuccessRate: +(successful.length / observations.length * 100).toFixed(2),
  failureRate: +((observations.length - successful.length) / observations.length * 100).toFixed(2),
  medianSuccessfulProcessingMs: (ranked[Math.floor((ranked.length - 1) / 2)] + ranked[Math.floor(ranked.length / 2)]) / 2,
  totalMeasuredMs: Math.round(performance.now() - start),
};
const analysis = reconcile(results).flatMap(document => document.matches.map(match => ({ file: document.name, type: match.type, peer: match.name })));
const stressPdf = await largeDigitalPdf();
const loadingBegan = performance.now();
const loaded = await processDocument('digital-load-test.pdf', new Uint8Array(stressPdf), runtime);
const digitalPdfLoadTest = {
  invoices: loaded.invoices.length,
  distinctNumbers: new Set(loaded.invoices.map(i => i.number)).size,
  pages: loaded.units,
  ocrPages: loaded.ocrPages,
  sizeBytes: stressPdf.length,
  ms: Math.round(performance.now() - loadingBegan),
};
if (digitalPdfLoadTest.distinctNumbers !== 1000 || loaded.units !== 1000 || loaded.ocrPages !== 0) throw new Error('Digital PDF load test did not extract 1,000 distinct invoices.');
await mkdir('docs', { recursive: true });
await writeFile('docs/evaluation.json', JSON.stringify({ summary, digitalPdfLoadTest, observations, reconciliation: analysis, runtime: { node: process.version, architecture: process.arch, platform: process.platform } }, null, 2) + '\n');
console.log(JSON.stringify({ summary, digitalPdfLoadTest, observations: observations.map(({ file, outcome, incorrectFields, error, ms }) => ({ file, outcome, incorrectFields, error, ms })) }, null, 2));
