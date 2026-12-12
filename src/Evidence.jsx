import React,{lazy,Suspense,useEffect,useState} from 'react';
import {FileSearch,ZoomIn,ZoomOut} from 'lucide-react';
import {pageExcerpt} from './library.mjs';
import {sourceLabel} from './Compare.jsx';

const Preview=lazy(()=>import('./Preview.jsx'));

function SheetRow({workspace,record,invoice}) {
  const [values,setValues]=useState(null);
  const [error,setError]=useState('');
  const {sheet,row}=invoice.source ?? {};
  useEffect(()=>{
    let cancelled=false;
    async function load() {
      const XLSX=await import('xlsx');
      const bytes=await (await workspace.file(record.id)).arrayBuffer();
      if(cancelled)return;
      const csv=record.name.toLowerCase().endsWith('.csv');
      const book=XLSX.read(csv?new TextDecoder().decode(bytes):new Uint8Array(bytes),{
        type:csv?'string':'array', raw:csv, sheets:sheet, sheetRows:row, cellFormula:false,
      });
      const source=book.Sheets[sheet];
      if(!source?.['!ref'])throw new Error();
      const range=XLSX.utils.decode_range(source['!ref']);
      const cells=[];
      for(let c=range.s.c;c<=Math.min(range.e.c,range.s.c+99);c++){
        const address=XLSX.utils.encode_cell({r:row-1,c});
        const cell=source[address];
        if(cell!=null)cells.push([address,XLSX.utils.format_cell(cell)]);
      }
      if(!cells.length)throw new Error();
      if(!cancelled)setValues(cells);
    }
    load().catch(()=>{if(!cancelled)setError('Row unavailable. Open the original file or inspect the extracted text.');});
    return ()=>{cancelled=true;};
  },[record.id,workspace,sheet,row]);
  if(!values)return <p className="muted">{error || 'Reading source row…'}</p>;
  return <div className="sheet-row"><h3>{sheet} · Row {row}</h3>
    <p>First source row for this invoice</p>
    <dl>{values.map(([cell,value])=><div key={cell}><dt>{cell}</dt><dd>{value}</dd></div>)}</dl>
  </div>;
}

export function Evidence({workspace,record,invoice}){
  const [zoom,setZoom]=useState(100);
  const scroll=React.useRef(null);
  useEffect(()=>{scroll.current?.scrollTo(0,0);setZoom(100);},[invoice.source?.firstPage,invoice.source?.row,invoice.source?.sheet]);
  const preview=record.kind==='PDF'||/\.(jpe?g|png)$/i.test(record.name);
  return <section className="evidence" aria-label="Original document">
    <div className="proof-tools"><span><FileSearch size={17}/> {sourceLabel(invoice)||'Original'}</span>
      {preview && <div><button className="icon-button" disabled={zoom<=75} aria-label="Zoom out" onClick={()=>setZoom(zoom-25)}><ZoomOut size={17}/></button>
      <button className="zoom-number" title="Reset zoom" onClick={()=>setZoom(100)}>{zoom}%</button>
      <button className="icon-button" disabled={zoom>=200} aria-label="Zoom in" onClick={()=>setZoom(zoom+25)}><ZoomIn size={17}/></button></div>}
    </div>
    <div className="proof-scroll" ref={scroll}>
      {preview ? <Suspense fallback={<p className="muted">Loading preview…</p>}>
        <Preview workspace={workspace} record={record} initialPage={invoice.source?.firstPage??1} zoom={zoom}/>
      </Suspense> : record.kind==='Spreadsheet' && invoice.source?.sheet ?
        <SheetRow key={JSON.stringify(invoice.source)} workspace={workspace} record={record} invoice={invoice}/> :
        <><h3>Extracted text</h3><pre className="source-text">{pageExcerpt(record.text,invoice.source?.firstPage)||record.text}</pre></>}
    </div>
  </section>;
}
