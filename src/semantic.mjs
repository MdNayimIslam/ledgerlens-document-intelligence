// Each row is a context in a small, auditable domain corpus. A token's
// embedding is its normalized incidence vector across those contexts.
const contexts = [
  'vat gst tax taxation duty',
  'seller supplier vendor merchant provider',
  'buyer client customer purchaser',
  'billing invoice receipt bill document',
  'total balance payable due',
  'delivery transport shipping freight logistics courier',
  'parcel postage shipping freight delivery dispatch',
  'courier transport haulage logistics shipment freight',
  'monitor display screen electronics',
  'chair seating seat furniture desk',
  'software subscription licence license saas renewal',
  'hosting cloud server computing subscription',
  'duplicate duplicated copy repeated',
  'conflict discrepancy differs mismatch inconsistent',
  'office supplies stationery paper pens',
  'paper printing printer cartridges ink',
  'travel flight airfare ticket airline',
  'travel taxi mileage transportation fare',
  'accommodation hotel lodging room',
  'equipment hardware machinery tools',
  'fuel diesel petrol gasoline',
  'electricity energy power utility utilities',
  'rental rent lease property',
  'legal professional lawyer attorney counsel',
  'consulting advisory professional services consultancy',
  'catering food meal restaurant dining',
  'refund return credit reimbursement',
  'advertising marketing promotion campaign',
  'design artwork illustration graphics creative',
  'mobile phone telephone telecom communications',
  'training course education tuition',
  'insurance coverage premium policy',
].map(line => line.split(' '));

const vectors = new Map();
for (const [i, row] of contexts.entries()) for (const term of row) {
  if (!vectors.has(term)) vectors.set(term, new Float32Array(contexts.length));
  vectors.get(term)[i] = 1;
}
for (const vector of vectors.values()) {
  const norm = Math.hypot(...vector);
  for (let i = 0; i < vector.length; i++) vector[i] /= norm;
}
const related = new Map();
for (const [term, vector] of vectors) {
  const neighbors = [];
  for (const [other, candidate] of vectors) {
    if (term === other) continue;
    const cosine = vector.reduce((sum, v, i) => sum + v * candidate[i], 0);
    if (cosine >= 0.4) neighbors.push([other, cosine]);
  }
  related.set(term, neighbors.sort((a, b) => b[1] - a[1]));
}

export function semanticSimilarity(term, tokens) {
  const nearest = related.get(term)?.find(([word]) => tokens.has(word));
  return nearest?.[1] ?? 0;
}
