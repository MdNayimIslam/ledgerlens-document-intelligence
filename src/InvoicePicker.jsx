import React, {useState} from 'react';
import {locateInvoice,nextIssue} from './library.mjs';
import {ChevronRight} from 'lucide-react';

export function InvoicePicker({record,index,disabled,choose}){
  const [message,setMessage]=useState('');
  const flagged=new Set(record.issues.map(i=>i.index));
  const next=nextIssue(record.issues,index);
  function go(i){setMessage('');choose(i);}
  return <>
    {record.invoices.length>8 && <form className="invoice-jump" onSubmit={event=>{
      event.preventDefault();
      const field=event.currentTarget.elements.invoiceNumber;
      const found=locateInvoice(record.invoices,field.value);
      if(found===-1)setMessage('No unique match. Select the invoice from the list.');
      else {go(found);field.value='';}
    }}>
      <input type="search" name="invoiceNumber" placeholder="Find invoice by exact ID" aria-label="Find invoice by exact ID" disabled={disabled} required/>
      <button className="button secondary" disabled={disabled}>Find</button>
    </form>}
    {message && <p role="status" className="muted">{message}</p>}
    <div className="pick-invoice"><label className="select-label">Invoice
      <select disabled={disabled} value={index} onChange={event=>go(Number(event.target.value))}>
        {record.invoices.map((entry,i)=><option key={i} value={i}>{i+1} · {entry.number ?? 'No ID'}{flagged.has(i)?' · Review':''}</option>)}
      </select></label>
      {next!==null && <button className="text-button" disabled={disabled} onClick={()=>go(next)}>Next flagged invoice <ChevronRight size={14}/></button>}
    </div>
  </>;
}
