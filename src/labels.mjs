// Small local nearest-neighbour model for noisy headings. Reject unfamiliar
// and ambiguous labels. It classifies the label only, never generates a value.
const training = {
  number: ['invoice number','invoice identifier','invoice reference','invoice id','receipt number','receipt id','invoice no','bill number','bill no','reference number'],
  date: ['invoice date','date of invoice','date of issue','issue date','billing date','receipt date','invoiced on','issued on','date issued'],
  supplier: ['supplier name','supplier','vendor','vendor name','merchant name','merchant','seller name','billed by','issued by','service provider'],
  customer: ['customer name','client name','bill to','billed to','sold to','buyer name','customer','purchaser','recipient name','invoiced to'],
  subtotal: ['subtotal','sub total','net amount','total excluding tax','amount before tax','net total','total before vat','total excl vat'],
  tax: ['tax amount','total tax','vat amount','gst amount','sales tax','tax payable','vat total','tax charged','total vat'],
  total: ['grand total','invoice total','total amount','total payable','amount payable','total due','total including tax','gross total','gross amount','balance due','amount due'],
  currency: ['currency','currency code','invoice currency','transaction currency'],
  ignore: ['payment due date','due date','purchase order number','reference date','credit limit','discount total','order number','tax invoice','tax number','vat number','supplier id','customer id','subtotal discount','tax rate','amount paid','shipping address','delivery date','payment date','line total','total quantity'],
};
const normalize = text => text.toLowerCase().replace(/[0]/g, 'o').replace(/1/g,'i').replace(/[^a-z]+/g, ' ').trim();
function vector(text) {
  const grams = new Set(text.split(' '));
  for (const token of text.split(' ')) {
    const padded = '^' + token + '$';
    for (let i = 0; i < padded.length - 2; i++) grams.add('~' + padded.slice(i, i + 3));
  }
  return grams;
}
const model = Object.entries(training).flatMap(([key, labels]) => labels.map(label => ({ key, grams:vector(label) })));
export function classifyHeading(label) {
  if (label.length > 48 || !/^[a-z01 ._-]+$/i.test(label)) return null;
  const normalized = normalize(label);
  if (normalized.length < 5 || /\b(?:due date|vendor id|supplier id|customer id|buyer id|client id|tax id|id number|rate|paid|discount|percent|purchase|shipping|order)\b/.test(normalized)) return null;
  const query = vector(normalized);
  const scores = new Map();
  for (const {key, grams} of model) {
    let overlap = 0;
    for (const term of query) if (grams.has(term)) overlap++;
    const score = overlap / Math.sqrt(grams.size * query.size);
    scores.set(key, Math.max(score, scores.get(key) || 0));
  }
  const [[key,best],[,second]] = [...scores].sort((a,b) => b[1]-a[1]);
  return key !== 'ignore' && best >= 0.81 && best-second >= 0.12 ? {key, similarity: +best.toFixed(3)} : null;
}
