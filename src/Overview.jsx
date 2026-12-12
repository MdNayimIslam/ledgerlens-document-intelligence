import React from 'react';
import { Upload, ShieldCheck } from 'lucide-react';

const labels=[['validated','Validated'],['review','Needs review'],['failed','Failed'],['active','In progress']];
export function Overview({counts,filter,setFilter,upload,browse,disabled,api}) {
  const [drag,setDrag]=React.useState(false);
  let offset=0;
  const parts=labels.filter(([id])=>counts[id]>0);
  return <section className="summary" aria-label="Workspace summary">
    <div className={'intake'+(drag?' drag':'')} onDragOver={event=>{event.preventDefault();setDrag(true)}}
      onDragLeave={event=>{if (!event.currentTarget.contains(event.relatedTarget))setDrag(false)}}
      onDrop={event=>{event.preventDefault();setDrag(false);void upload([...event.dataTransfer.files])}}>
      <img src="/inbox.svg" alt="" className="intake-art"/>
      <div className="intake-text">
        <h2>{drag?'Release to upload':'Drop documents here'}</h2>
        <p>PDF, JPG, PNG, TIFF, XLSX, XLS or CSV</p>
        <button className="button browse" onClick={browse} disabled={disabled}><Upload size={17}/> Browse files</button>
        <small>Up to 12 files · 40 MB each · 80 MB per batch</small>
      </div>
    </div>
    <div className="distribution">
      <div className="dist-title"><h2>Processing overview</h2><span title={api?'Local API workspace':'Files stay on this device'}><ShieldCheck size={15}/>{api?'Local API':'On device'}</span></div>
      <div className="dist-data">
        <button className="ring" onClick={()=>setFilter('all')} aria-label={'All documents, '+counts.all} title="Show all statuses">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="51" stroke="var(--line)"/>
            {parts.map(([id])=>{
              const arc=counts[id]*100/counts.all;
              const gap=parts.length===1?0:Math.min(1.2,arc*.14);
              const start=offset+gap/2;
              offset+=arc;
              return <circle className={'segment '+id} key={id} cx="60" cy="60" r="51" pathLength="100" stroke="currentColor" strokeDasharray={(arc-gap)+' 100'} strokeDashoffset={-start}/>;
            })}
          </svg>
          <strong style={{fontSize:counts.all>999?'21px':undefined}}>{counts.all}</strong><small>{counts.all===1?'Document':'Documents'}</small>
        </button>
        <div className="legend">{labels.map(([id,label])=><button key={id} onClick={()=>setFilter(filter===id?'all':id)} aria-pressed={filter===id}>
          <i className={'segment '+id}/>{label}<b>{counts[id]}</b></button>)}</div>
      </div>
    </div>
  </section>;
}
