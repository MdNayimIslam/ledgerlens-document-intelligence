import React, {useEffect,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight} from 'lucide-react';

export default function Preview({workspace,record,initialPage,zoom=100}) {
  const [page,setPage]=useState(initialPage);
  const [message,setMessage]=useState('Rendering original…');
  const canvas=useRef(null);
  const source=useRef(null);

  // Keep a single PDF handle while browsing the document. Only rasterise the visible page.
  useEffect(()=>{
    let stale=false;
    let task;
    const ready=(async()=>{
      const file=await workspace.file(record.id);
      if(record.kind!=='PDF')return file;
      const [pdf,worker]=await Promise.all([import('pdfjs-dist'),import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
      pdf.GlobalWorkerOptions.workerSrc=worker.default;
      const bytes=await file.arrayBuffer();
      if(stale)return;
      task=pdf.getDocument({data:bytes,isEvalSupported:false,enableXfa:false,useSystemFonts:true});
      return task.promise;
    })();
    source.current=ready;
    return ()=>{stale=true;void task?.destroy();};
  },[workspace,record.id,record.kind]);
  useEffect(()=>setPage(initialPage),[initialPage]);
  useEffect(()=>{
    let stale=false;
    let render;
    async function draw(){
      setMessage('Rendering original…');
      const file=await source.current;
      const target=canvas.current;
      if(stale || !target) return;
      if(record.kind==='PDF'){
        const p=await file.getPage(page);
        if(stale)return;
        const base=p.getViewport({scale:1});
        const viewport=p.getViewport({scale:1800/Math.max(base.width,base.height)});
        target.width=Math.ceil(viewport.width);
        target.height=Math.ceil(viewport.height);
        render=p.render({canvas:target,canvasContext:target.getContext('2d'),viewport});
        try { await render.promise; } finally { p.cleanup(); }
      }else{
        const image=await createImageBitmap(file);
        try {
          if(stale)return;
          const scale=Math.min(1,1800/Math.max(image.width,image.height));
          target.width=image.width*scale;
          target.height=image.height*scale;
          target.getContext('2d').drawImage(image,0,0,target.width,target.height);
        }finally{image.close();}
      }
      if(!stale)setMessage('');
    }
    draw().catch(()=>{if(!stale)setMessage('Preview unavailable. Download the original or read the source text.');});
    return ()=>{stale=true;render?.cancel();};
  },[workspace,record.id,record.kind,page]);
  return <div className="source-preview">
    {record.units>1 && <form className="pair-pages" onSubmit={event=>{
      event.preventDefault();
      setPage(Number(event.currentTarget.elements.pageNumber.value));
    }}>
      <button type="button" aria-label="Previous page" disabled={page<=1} onClick={()=>setPage(page-1)}><ChevronLeft size={15}/></button>
      <input aria-label="Go to page" type="number" name="pageNumber" key={page} min="1" max={record.units} required defaultValue={page}/>
      <span>of {record.units}</span><button type="submit">Go</button>
      <button type="button" aria-label="Next page" disabled={page>=record.units} onClick={()=>setPage(page+1)}><ChevronRight size={15}/></button>
    </form>}
    {page!==initialPage && <button className="text-button reset-page" onClick={()=>setPage(initialPage)}>Return to invoice page {initialPage}</button>}
    {message && <p role="status">{message}</p>}
    <canvas style={{width:zoom+'%'}} key={page} hidden={!!message} ref={canvas} aria-label={'Original page '+page}/>
  </div>;
}
