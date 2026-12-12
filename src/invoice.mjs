import { semanticSimilarity } from './semantic.mjs';
const fields = {
  number: [/(?:invoice\s*(?:number|no\.?|#|id|num|ref)|receipt\s*(?:no\.?|#|number)|invoice(?=\s*:))/i, 'invoice number'],
  date: [/(?:invoice\s*date|issue\s*date|date\s*issued|date)/i, 'date'],
  supplier: [/(?:supplier(?:\s+name)?|vendor(?:\s+name)?|seller|billed\s+by|from)/i, 'supplier'],
  customer: [/(?:customer(?:\s+name)?|client(?:\s+name)?|billed\s+to|bill\s+to|buyer)/i, 'customer'],
  subtotal: [/(?:sub[ -]?total|net(?:\s+amount)?)/i, 'subtotal'],
  tax: [/(?:total\s+(?:tax|vat|gst)|sales\s+tax|tax(?:\s+amount)?|vat(?:\s+amount)?|gst)/i, 'tax'],
  total: [/(?:invoice\s+total|grand\s+total|amount\s+due|balance\s+due|total\s+amount|total)/i, 'total'],
  currency: [/(?:currency(?:\s+code)?)/i, 'currency'],
};
export const fieldKeys = Object.keys(fields);
export const currencies = ['USD', 'EUR', 'GBP', 'BDT', 'AUD', 'CAD', 'INR', 'SGD', 'CHF', 'NZD', 'SEK', 'DKK', 'NOK', 'AED', 'SAR', 'JPY', 'CNY'];
export const emptyInvoice = () => ({ ...Object.fromEntries(fieldKeys.map(key => [key, null])), items: [], evidence: {} });
const moneyKeys = new Set(['subtotal', 'tax', 'total']);

export function amount(value) {
  if (typeof value === 'number') return Number.isFinite(value) && Math.abs(value) < 1e12 ? value : null;
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  const negative = /^\([^()]+\)$/.test(raw);
  if (/[()]/.test(raw) && (!negative || raw.includes('-'))) return null;
  if (/\d\s+\d/.test(raw) && !/^\d{1,3}(?:\s\d{3})+(?:[.,]\d{1,2})?$/.test(raw)) return null;
  let clean = raw.replace(/[()\s'’£€$₹৳¥]/g, '').replace(new RegExp(currencies.join('|'), 'gi'), '');
  if (/^-?\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(clean)) clean = clean.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d+,\d{1,2}$/.test(clean)) clean = clean.replace(',', '.');
  else if (/^-?\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(clean)) clean = clean.replace(/,/g, '');
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(clean)) return null;
  const result = Number(clean) * (negative ? -1 : 1);
  return Math.abs(result) < 1e12 ? result : null;
}

function validDate(year, month, day) {
  const result = new Date(Date.UTC(year, month - 1, day));
  if (result.getUTCFullYear() !== year || result.getUTCMonth() + 1 !== month || result.getUTCDate() !== day) return null;
  return result.toISOString().slice(0, 10);
}

export function dateValue(value) {
  const raw = String(value ?? '').trim();
  const iso = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:T\d{2}:\d{2}.*)?$/);
  if (iso) return validDate(...iso.slice(1).map(Number));
  const slash = raw.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);
  if (slash) {
    const [, a, b, y] = slash.map(Number);
    if (a > 12 && b <= 12) return validDate(y, b, a);
    if (b > 12 && a <= 12) return validDate(y, a, b);
    return null;
  }
  const us = raw.match(/^([a-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/i);
  if (us) return dateValue(us[2] + ' ' + us[1] + ' ' + us[3]);
  const names = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
  const named = raw.match(/^(\d{1,2})\s+([a-z]{3,9})[ ,]+(\d{4})$/i);
  if (named) return validDate(Number(named[3]), names.indexOf(named[2].slice(0, 3).toLowerCase()) + 1, Number(named[1]));
  return null;
}

export function normalize(key, value) {
  if (moneyKeys.has(key)) return amount(value);
  if (key === 'date') return dateValue(value);
  const raw = String(value ?? '').trim().slice(0, 240);
  if (key === 'currency') return currencies.includes(raw.toUpperCase()) ? raw.toUpperCase() : null;
  if (key === 'number') return /^[a-z0-9][\p{L}\p{N}\s._/\-]{0,79}$/iu.test(raw) && /\d/.test(raw) ? raw : null;
  return raw || null;
}

function store(invoice, key, value, evidence) {
  const normalized = normalize(key, value);
  if (normalized === null || invoice.evidence[key]?.startsWith('Conflicting values')) return;
  if (invoice[key] !== null && invoice[key] !== normalized) {
    invoice[key] = null;
    invoice.evidence[key] = 'Conflicting values in source. Verify manually.';
  } else if (invoice[key] === null) {
    invoice[key] = normalized;
    invoice.evidence[key] = evidence.slice(0, 300);
  }
}

function fieldLine(line, key) {
  const pattern = fields[key][0].source;
  const explicit = line.match(new RegExp('^' + pattern + '\\s*(?:[:=]|\\s[-–]\\s)\\s*(.+)$', 'i'));
  if (explicit) return explicit[1];
  const spaced = line.match(new RegExp('^' + pattern + '\\s{2,}(.+)$', 'i'));
  if (spaced) return spaced[1];
  if (moneyKeys.has(key) || key === 'date' || key === 'number' || key === 'currency') {
    const plain = line.match(new RegExp('^' + pattern + '\\s+([#£€$₹৳¥0-9A-Z(].*)$', 'i'));
    return plain?.[1];
  }
}

const itemNames = {
  description: /^(?:description|item(?: description)?|product|service)$/,
  quantity: /^(?:quantity|qty|units)$/,
  unitPrice: /^(?:unit price|price|rate)$/,
  amount: /^(?:line total|line amount|amount|total)$/,
};
const header = value => String(value ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ');
const rowItems = row => {
  const item = { description: String(row.description ?? '').trim().slice(0, 240), quantity: amount(row.quantity), unitPrice: amount(row.unitPrice), amount: amount(row.amount) };
  return item.description && (item.amount !== null || item.quantity !== null || item.unitPrice !== null) ? item : null;
};

export function fromText(text) {
  const invoice = emptyInvoice();
  let inTable = false;
  let pending = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/[：]/g, ':');
    if (!line) continue;
    const matches = fieldKeys.map(key => [key, fieldLine(line, key)]).filter(([, value]) => value);
    const label = line.match(/^(bill to|billed to|customer|client|supplier|vendor|seller):?$/i);
    if (label) { pending = /^(supplier|vendor|seller)$/i.test(label[1]) ? 'supplier' : 'customer'; continue; }
    if (pending && !matches.length && !/[:|]|^(?:description|item|page |invoice|date|total|tax|quantity)/i.test(line)) {
      store(invoice, pending, line, line);
      pending = null;
      continue;
    }
    pending = null;
    if (matches.length) {
      for (const [key, value] of matches) store(invoice, key, value, line);
      if (matches.some(([key]) => moneyKeys.has(key))) inTable = false;
      continue;
    }
    if (/(?:description|item|product).*?(?:quantity|qty).*?(?:amount|total)/i.test(line)) {
      inTable = true;
      continue;
    }
    if (inTable) {
      const columns = line.split(/\s*\|\s*|\t+|\s{2,}/);
      const loose = line.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s+([$£€]?[-\d.,]+)\s+([$£€]?[-\d.,]+)$/);
      const [, description, quantity, unitPrice, lineAmount] = columns.length === 4 ? [null, ...columns] : loose ?? [];
      const item = rowItems({ description, quantity, unitPrice, amount: lineAmount });
      if (item) invoice.items.push(item);
    }
  }
  if (!invoice.currency) {
    const codes = [...new Set(text.match(new RegExp('\\b(?:' + currencies.join('|') + ')\\b', 'g')) ?? [])];
    if (codes.length === 1) store(invoice, 'currency', codes[0], 'Currency code present in document');
    const uniqueSymbols = Object.entries({ '£': 'GBP', '€': 'EUR', '৳': 'BDT', '₹': 'INR' }).filter(([symbol]) => text.includes(symbol));
    if (!invoice.currency && uniqueSymbols.length === 1 && !/[$¥]/.test(text)) store(invoice, 'currency', uniqueSymbols[0][1], 'Unambiguous currency symbol present in document');
  }
  return invoice;
}

export function fromSheet(rows, name) {
  const groups = new Map();
  const output = [];
  for (let index = 0; index < rows.length; index += 1) {
    const values = rows[index];
    const columns = values.map(header);
    const indexes = {};
    for (const key of fieldKeys) indexes[key] = columns.findIndex(value => new RegExp('^' + fields[key][0].source + '$', 'i').test(value));
    if (indexes.number < 0 || fieldKeys.filter(key => indexes[key] >= 0).length < 3) continue;
    const itemIndexes = Object.fromEntries(Object.entries(itemNames).map(([key, regex]) => [key, columns.findIndex(value => regex.test(value))]));
    itemIndexes.amount = columns.findIndex((value, i) => i !== indexes.total && itemNames.amount.test(value));
    for (let rowIndex = index + 1; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex];
      if (!row.some(value => String(value ?? '').trim())) continue;
      const invoiceNumber = normalize('number', row[indexes.number]);
      const hasInvoiceFields = fieldKeys.some(key => indexes[key] >= 0 && normalize(key, row[indexes[key]]) !== null);
      if (!hasInvoiceFields) continue;
      const parsed = emptyInvoice();
      for (const key of fieldKeys) if (indexes[key] >= 0) store(parsed, key, row[indexes[key]], name + ' · row ' + (rowIndex + 1) + ' · ' + values[indexes[key]]);
      const item = rowItems(Object.fromEntries(Object.entries(itemIndexes).map(([key, column]) => [key, row[column]])));
      const groupKey = JSON.stringify([invoiceKey(parsed), supplierKey(parsed.supplier)]);
      const previous = groups.get(groupKey);
      // Only collapse consistent line rows. Repeated ledger entries must remain reviewable.
      const append = item && invoiceNumber && previous?.items.length &&
        fieldKeys.every(key => parsed[key] === null || previous[key] === null || previous[key] === parsed[key]);
      if (append) {
        for (const key of fieldKeys) if (parsed[key] !== null) store(previous, key, parsed[key], parsed.evidence[key]);
        previous.items.push(item);
      } else {
        if (item) parsed.items.push(item);
        output.push(parsed);
        groups.set(groupKey, parsed);
      }
    }
    break;
  }
  return output;
}

const supplierKey = value => value?.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export const invoiceKey = invoice => invoice.number?.trim().toUpperCase().replace(/\s/g, '') ?? null;

export function validate(invoice) {
  const output = [];
  for (const key of fieldKeys) if (invoice[key] === null) output.push({ type: 'missing', field: key, message: 'Missing or uncertain ' + fields[key][1] + '.' });
  for (const key of moneyKeys) if (invoice[key] !== null && invoice[key] < 0) output.push({ type: 'amount', field: key, message: fields[key][1] + ' is negative. Check for a credit note.' });
  const minor = value => Math.round(value * 100);
  if ([invoice.subtotal, invoice.tax, invoice.total].every(value => value !== null) && minor(invoice.subtotal) + minor(invoice.tax) !== minor(invoice.total)) {
    output.push({ type: 'calculation', field: 'total', message: 'Subtotal plus tax does not equal the invoice total.' });
  }
  const complete = invoice.items.length && invoice.items.every(item => item.amount !== null);
  if (complete && invoice.subtotal !== null && invoice.items.reduce((sum, item) => sum + minor(item.amount), 0) !== minor(invoice.subtotal)) {
    output.push({ type: 'calculation', field: 'items', message: 'Line item amounts do not add up to the subtotal.' });
  }
  for (const [index, item] of invoice.items.entries()) {
    if (!item.description || [item.quantity, item.unitPrice, item.amount].some(n => n === null || n < 0)) {
      output.push({ type: 'item', field: 'items', message: 'Verify missing or negative values on item ' + (index + 1) + '.' });
    }
    if ([item.quantity, item.unitPrice, item.amount].every(value => value !== null) && minor(item.quantity * item.unitPrice) !== minor(item.amount)) {
      output.push({ type: 'calculation', field: 'items', message: 'Quantity × unit price differs from the amount on item ' + (index + 1) + '.' });
    }
  }
  return output;
}

export const statusLabels = { queued: 'Queued', processing: 'Processing', validated: 'Validated', review: 'Needs review', failed: 'Failed' };

export function reconcile(documents) {
  const groups = new Map();
  const output = documents.map(document => ({
    ...document,
    issues: (document.invoices ?? []).flatMap((invoice, index) => validate(invoice).map(issue => ({ ...issue, index }))),
    matches: [],
  }));
  for (const document of output) {
    for (const [index, invoice] of (document.invoices ?? []).entries()) {
      const key = invoiceKey(invoice);
      if (!key) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ document, invoice, index });
    }
  }
  for (const group of groups.values()) {
    if (group.length > 100) {
      for (const { document, index } of group) {
        document.issues.push({ type: 'duplicate', index, field: 'number', message: 'More than 100 records share this number. Review these records manually.' });
      }
      continue;
    }
    for (const [position, entry] of group.entries()) {
      for (const peer of group.slice(position + 1)) {
        const vendor = supplierKey(entry.invoice.supplier);
        const otherVendor = supplierKey(peer.invoice.supplier);
        if (vendor && otherVendor && vendor !== otherVendor) continue;
        const diff = ['date', 'customer', 'subtotal', 'tax', 'total', 'currency'].filter(key => entry.invoice[key] !== null && peer.invoice[key] !== null && String(entry.invoice[key]).toLowerCase() !== String(peer.invoice[key]).toLowerCase());
        const compared = ['total', 'currency'].filter(key => entry.invoice[key] !== null && peer.invoice[key] !== null);
        const crossSource = entry.document.kind !== peer.document.kind;
        const type = diff.length ? 'Conflict' : !crossSource ? 'Duplicate' : vendor && otherVendor && compared.length === 2 ? 'Cross-checked' : 'Partial match';
        for (const [side, other] of [[entry, peer], [peer, entry]]) {
          side.document.matches.push({ id: other.document.id, name: other.document.name, type, fields: diff, number: side.invoice.number });
          if (type === 'Conflict' || type === 'Duplicate') {
            side.document.issues.push({ type: type.toLowerCase(), index: side.index, field: diff[0] ?? 'number', message: type === 'Conflict' ? 'Invoice differs from ' + other.document.name + ' on ' + diff.join(', ') + '.' : 'Potential duplicate in ' + other.document.name + '.' });
          }
        }
      }
    }
  }
  for (const document of output) {
    if (document.status === 'review' || document.status === 'validated') document.status = document.issues.length ? 'review' : 'validated';
  }
  return output;
}

const words = text => (text.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? []).filter(term => !['a', 'an', 'the', 'for', 'of', 'to', 'and'].includes(term));

export function searchDocuments(documents, query, mode = 'keyword') {
  const terms = words(query);
  if (!terms.length) return documents;
  const candidates = documents.map(document => {
    const values = (document.invoices ?? []).flatMap(invoice => [
      ...fieldKeys.map(key => invoice[key]), ...invoice.items.map(item => item.description),
    ]);
    const tokens = new Set(words([document.name, document.text, ...values,
      ...(document.issues ?? []).map(issue => issue.message)].join(' ')));
    const score = terms.reduce((total, token) => {
      if (tokens.has(token)) return total + 4;
      return mode === 'semantic' ? total + semanticSimilarity(token, tokens) : total;
    }, 0);
    return { document, score };
  });
  return candidates.filter(item => mode === 'semantic' ? item.score > 0 : item.score >= 4 * terms.length).sort((a, b) => b.score - a.score).map(item => item.document);
}

export function correctedInvoice(previous, changes) {
  const updated = { ...previous, evidence: { ...previous.evidence } };
  for (const key of fieldKeys) {
    if (!(key in changes) || typeof changes[key] === 'object' && changes[key] !== null) continue;
    const result = normalize(key, changes[key]);
    if (result === null && changes[key] !== null && String(changes[key]).trim()) throw new Error('Enter a valid ' + fields[key][1] + '. Dates use YYYY-MM-DD.');
    if (result === updated[key]) continue;
    updated[key] = result;
    updated.evidence[key] = 'Manual correction';
  }
  if ('items' in changes) {
    if (!Array.isArray(changes.items) || changes.items.length > 5000) throw new Error('Invalid line item list.');
    const items = changes.items.map((item, index) => {
      if (!item || typeof item.description !== 'string' || !item.description.trim()) throw new Error('Enter a description for item ' + (index + 1) + '.');
      const parsed = rowItems(item);
      if (!parsed || ['quantity', 'unitPrice', 'amount'].some(key => String(item[key] ?? '').trim() && parsed[key] === null)) throw new Error('Check the numbers on item ' + (index + 1) + '.');
      return parsed;
    });
    if (JSON.stringify(items) !== JSON.stringify(previous.items)) {
      updated.items = items;
      updated.evidence.items = 'Manual correction';
    }
  }
  return updated;
}
