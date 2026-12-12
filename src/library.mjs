const collate = new Intl.Collator('en', {numeric:true,sensitivity:'base'});

export function libraryRows(rows, {status='all', kind='all', sort='', descending=false} = {}) {
  const result = rows.filter(doc => (status === 'all' || (status === 'active'
    ? ['queued','processing'].includes(doc.status) : doc.status === status))
    && (kind === 'all' || doc.kind === kind));
  if (!sort) return result; // Preserve semantic relevance until explicitly sorted.
  function key(d) {
    const invoice = d.invoices[0];
    if (sort === 'number') return invoice?.number;
    if (sort === 'total') return d.invoices.length===1 ? invoice.total : null;
    return d[sort];
  }
  return result.sort((a,b)=>{
    const x=key(a), y=key(b);
    if(x==null || y==null) return Number(x==null)-Number(y==null);
    if(sort==='total') {
      const currency=collate.compare(a.invoices[0].currency || '',b.invoices[0].currency || '');
      if(currency) return currency;
    }
    return (descending ? -1 : 1) * (sort==='total' ? x-y : collate.compare(x,y));
  });
}

export function paginate(rows, page, limit=20){
  const pages=Math.max(1,Math.ceil(rows.length/limit));
  const current=Math.min(pages,Math.max(1,page));
  const start=(current-1)*limit;
  return {pages,current,start,visible:rows.slice(start,start+limit)};
}

export function overview(documents){
  const counts={all:documents.length,validated:0,review:0,failed:0,active:0};
  for(const doc of documents){
    if(doc.status==='queued'||doc.status==='processing') counts.active++;
    else if(['validated','review','failed'].includes(doc.status)) counts[doc.status]++;
  }
  return counts;
}

// Never include a neighbouring invoice in the focused source excerpt.
export function pageExcerpt(text, page) {
  if (!text) return '';
  const start = text.startsWith('Page '+page+'\n') ? 0 : text.indexOf('\n\nPage '+page+'\n');
  if (start < 0) return '';
  const end=text.indexOf('\n\nPage '+(page+1)+'\n',start+1);
  return text.slice(start,end<0?undefined:end).trim();
}

export function locateInvoice(invoices, input) {
  const key=input.trim().toLowerCase();
  if(!key)return -1;
  const matches=invoices.reduce((list,invoice,index)=>{
    if(invoice.number?.trim().toLowerCase()===key)list.push(index);
    return list;
  },[]);
  return matches.length===1 ? matches[0] : -1;
}

export function nextIssue(issues, current) {
  const indexes=[...new Set(issues.map(i=>i.index))].sort((a,b)=>a-b);
  return indexes.find(i=>i>current) ?? indexes.find(i=>i!==current) ?? null;
}
