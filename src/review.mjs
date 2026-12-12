import { fieldKeys, statusLabels } from './invoice.mjs';

export function comparisons(documents) {
  const seen = new Set();
  const lookup = new Map(documents.map(doc => [doc.id,doc]));
  const rows = [];
  for (const doc of documents) {
    for (const match of doc.matches) {
      const peer = lookup.get(match.id);
      if (!peer) continue;
      const key = [doc.id+'#'+match.index,peer.id+'#'+match.peerIndex].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      const a = { doc, index:match.index, invoice:doc.invoices[match.index] };
      const b = { doc:peer, index:match.peerIndex, invoice:peer.invoices[match.peerIndex] };
      const [left,right] = a.doc.kind === 'Spreadsheet' ? [b,a] : [a,b];
      const sameCurrency = left.invoice.currency && left.invoice.currency === right.invoice.currency;
      const delta = sameCurrency && left.invoice.total != null && right.invoice.total != null ?
        (Math.round(right.invoice.total*100)-Math.round(left.invoice.total*100))/100 : null;
      rows.push({key,left,right,type:match.type,fields:match.fields,delta});
    }
  }
  const priority = ['Conflict','Duplicate','Partial match','Cross-checked'];
  return rows.sort((a,b)=>priority.indexOf(a.type)-priority.indexOf(b.type));
}

export async function auditWorkbook(documents) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  function add(name, headers, rows) {
    const ws = XLSX.utils.aoa_to_sheet([headers,...rows]);
    ws['!cols'] = headers.map((_,i) => ({wch:i === 0 ? 32 : 20}));
    ws['!autofilter'] = {ref:ws['!ref']};
    XLSX.utils.book_append_sheet(wb,ws,name);
  }
  add('Documents', ['Filename','Status','Invoices','OCR pages','Processing ms','Failure','Origin'],
    documents.map(d=>[d.name,statusLabels[d.status],d.invoices.length,d.ocrPages,d.processingMs,d.error,d.demo?'Sample':'Upload']));
  add('Invoices',['Filename',...fieldKeys,'OCR confidence','Sheet or page','Row'],
    documents.flatMap(d=>d.invoices.map(i=>[d.name,...fieldKeys.map(k=>i[k]),i.ocrConfidence,i.source?.sheet ?? i.source?.firstPage,i.source?.row])));
  add('Line items',['Filename','Invoice','Description','Qty','Unit price','Amount','Currency'],
    documents.flatMap(d=>d.invoices.flatMap(i=>i.items.map(l=>[d.name,i.number,l.description,l.quantity,l.unitPrice,l.amount,i.currency]))));
  add('Review',['Filename','Invoice','Check','Field','Explanation'],
    documents.flatMap(d=>d.issues.map(issue=>[d.name,d.invoices[issue.index]?.number,issue.type,issue.field,issue.message])));
  add('Reconciliation',['Document A','Document B','Invoice','Result','Differences','B minus A','Currency'],
    comparisons(documents).map(r=>[r.left.doc.name,r.right.doc.name,r.left.invoice.number,r.type,r.fields.join(', '),r.delta,r.delta == null ? null : r.left.invoice.currency]));
  add('Change log',['Filename','Time (UTC)','Action','Changes'],
    documents.flatMap(d=>d.history.map(entry=>[d.name,entry.time,entry.action,entry.changes?.map(c=>c.field+' '+(c.before ?? '—')+' → '+(c.after ?? '—')).join(', ')])));
  return XLSX.write(wb,{type:'array',bookType:'xlsx',compression:true});
}
