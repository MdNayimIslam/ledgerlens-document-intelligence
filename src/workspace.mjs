import { correctedInvoice, reconcile, searchDocuments } from './invoice.mjs';
import { checkUpload } from './upload.mjs';

export function newDocument(name, size, demo = false) {
  const label = name.split(/[/\\]/).pop().slice(0, 180);
  const kind = checkUpload(label, size);
  const time = new Date().toISOString();
  return {
    id: crypto.randomUUID(), name: label, size, kind, demo, status: 'queued',
    createdAt: time, updatedAt: time, progress: 0, invoices: [], text: '', error: null,
    history: [{ time, action: 'Queued' }], revision: 0,
  };
}

export function transitioned(document, patch, action) {
  const time = new Date().toISOString();
  if (patch.invoices?.length) {
    const [checked] = reconcile([{ ...document, ...patch, status: 'validated' }]);
    patch = { ...patch, status: checked.status, validationErrors: checked.issues };
  }
  return { ...document, ...patch, updatedAt: time, revision: document.revision + 1, history: action ? [...document.history, { time, action }].slice(-100) : document.history };
}

export function revise(document, index, changes, revision) {
  if (document.revision !== revision) throw new Error('This document has changed. Refresh it and make your edit again.');
  if (!Number.isInteger(index) || !document.invoices[index]) throw new Error('Invoice not found.');
  const invoices = [...document.invoices];
  const invoice = invoices[index];
  invoices[index] = correctedInvoice(invoice, changes);
  const edits = Object.keys(invoices[index].evidence).filter(key => invoice[key] !== invoices[index][key]);
  const confirmed = changes.confirmUncertain && (invoice.repeatedRows?.length && !invoice.rowsVerified || Object.keys(invoice.predictions ?? {}).length || invoice.ocrConfidence != null && !invoice.ocrReviewed);
  if (!edits.length && !confirmed) return document;
  const action = [edits.length && 'Corrected ' + edits.join(', '), confirmed && 'Verified against source'].filter(Boolean).join(' · ');
  const next = transitioned(document, { invoices }, action + ' on invoice ' + (index + 1));
  const describe = value => Array.isArray(value) ? value.length + (value.length === 1 ? ' line item' : ' line items') : value;
  next.history.at(-1).changes = edits.map(field => ({field, before:describe(invoice[field]), after:describe(invoices[index][field])}));
  return next;
}

export function listDocuments(documents, { q = '', mode = 'keyword', status = '' } = {}) {
  const sorted = reconcile(documents).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return searchDocuments(sorted, q, mode).filter(doc => !status || doc.status === status);
}

export function documentSummary(document) {
  const { text, ...summary } = document;
  return summary;
}
