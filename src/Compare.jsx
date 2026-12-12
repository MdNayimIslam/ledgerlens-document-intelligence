import React, {useMemo,useState} from 'react';
import { CheckCircle2, AlertTriangle, ArrowUpRight, GitCompareArrows } from 'lucide-react';
import { comparisons } from './review.mjs';

export function money(value,currency) {
  if (value == null) return '—';
  return (currency ? currency + ' ' : '') + value.toLocaleString('en-US',{minimumFractionDigits:currency==='JPY'?0:2, maximumFractionDigits:2});
}
export function sourceLabel(invoice) {
  const s = invoice?.source;
  if (!s) return '';
  if (s.sheet) return s.sheet+' · Row '+s.row;
  return s.firstPage===s.lastPage ? 'Page '+s.firstPage : 'Pages '+s.firstPage+'–'+s.lastPage;
}
function value(invoice,key) {
  if (key==='items') return invoice.items.map(i=>[i.description,i.quantity,'×',i.unitPrice,'=',i.amount].join(' ')).join(' · ');
  return ['total','subtotal','tax'].includes(key) ? money(invoice[key],invoice.currency) : invoice[key] ?? '—';
}
export function Compare({documents,show}) {
  const pairs = useMemo(()=>comparisons(documents),[documents]);
  const [status,setStatus]=useState('All');
  const [page,setPage]=useState(0);
  const filtered = pairs.filter(row=>status==='All'||row.type===status);
  const offset = Math.max(0, Math.min(page,Math.ceil(filtered.length/12)-1))*12;
  if (!pairs.length) return <div className="empty table-card"><span><GitCompareArrows/></span><h3>No matching invoices yet</h3><p>Load the sample batch or upload two sources with a shared invoice number.</p></div>;
  return <section aria-label="Invoice comparisons">
    <div className="compare-filter">{['All','Conflict','Duplicate','Partial match','Cross-checked'].map(key=>
      <button key={key} aria-pressed={status===key} onClick={()=>{setStatus(key);setPage(0)}}>{key} <b>{key==='All'?pairs.length:pairs.filter(r=>r.type===key).length}</b></button>)}</div>
    {!filtered.length && <p className="muted">No comparisons in this category.</p>}
    {filtered.slice(offset,offset+12).map(({key,type,left,right,fields,delta})=>{
      const clear = type==='Cross-checked';
        const sample = left.doc.demo && right.doc.demo;
        const exercise = sample && type === 'Conflict' && left.doc.name === 'studio-INV-1049.pdf'
          && right.doc.name === 'october-register.xlsx' && left.invoice.number === 'INV-1049'
          && left.invoice.subtotal === 240 && left.invoice.tax === 24 && left.invoice.total === 250
          && right.invoice.total === 264 && delta === 14 && left.invoice.currency === 'USD';
      return <article className="comparison" key={key}>
          <header><div><h2>{left.invoice.number}</h2><span>{sample && 'Sample · '}{left.invoice.supplier ?? right.invoice.supplier}</span></div>
          <strong className={'pair-status '+(clear?'pass':'check')}>{clear?<CheckCircle2 size={15}/>:<AlertTriangle size={15}/>}{type}</strong></header>
        <div className="pair-files">{[left,right].map(({doc,invoice,index},i)=>
          <button key={i} onClick={()=>show(doc,index)}><span>{i?'B':'A'} · {doc.kind} {sourceLabel(invoice) && ' / '+sourceLabel(invoice)}</span>
            <b>{doc.name} <ArrowUpRight size={15}/></b><strong>{money(invoice.total,invoice.currency)}</strong></button>)}</div>
        {fields.length>0 && <div className="pair-diffs">{fields.map(field=>
          <div key={field}><b>{field==='items'?'Line items':field}</b><span>{value(left.invoice,field)}</span><span>{value(right.invoice,field)}</span></div>)}</div>}
          {exercise && <div className="sample-guide">
            <div><strong>Sample exercise</strong><p>This PDF has a deliberate error. The subtotal ($240) plus tax ($24) matches the spreadsheet total of $264.</p></div>
            <button className="button secondary" onClick={()=>show(left.doc,left.index)}>Review sample PDF <ArrowUpRight size={15}/></button>
          </div>}
          <footer><span>{exercise ? 'Choose “Review calculated total” in the PDF details, then verify and save.' : type==='Conflict'? 'Check both sources before editing.' : clear ? 'Header values and line items agree.' : type==='Duplicate'?'Repeated invoice in the same document format.':'Incomplete or unverified evidence.'}</span>
          {delta !== null && <b>Δ B − A &nbsp; {money(delta,left.invoice.currency)}</b>}</footer>
      </article>;
    })}
    {filtered.length>12 && <div className="pair-pages"><button disabled={!offset} onClick={()=>setPage(offset/12-1)}>Previous</button>{offset+1}–{Math.min(offset+12,filtered.length)} of {filtered.length}<button disabled={offset+12>=filtered.length} onClick={()=>setPage(offset/12+1)}>Next</button></div>}
  </section>;
}
