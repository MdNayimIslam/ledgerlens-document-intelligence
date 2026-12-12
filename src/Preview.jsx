import React, {useEffect,useRef,useState} from 'react';

export default function Preview({workspace,record,initialPage}) {
  const [page, setPage]=useState(initialPage);
  const [message,setMessage]=useState('Rendering original…');
  const canvas=useRef(null);
  useEffect(()=>{
    let stale=false;
    let task;
    async function draw(){
      setMessage('Rendering original…');
      const file=await workspace.file(record.id);
      const target=canvas.current;
      if(stale || !target) return;
      if(record.kind==='PDF'){
        const [pdf,worker]=await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
        pdf.GlobalWorkerOptions.workerSrc=worker.default;
        const bytes=await file.arrayBuffer();
        if(stale) return;
        task=pdf.getDocument({data:bytes,isEvalSupported:false,enableXfa:false,useSystemFonts:true});
        const doc=await task.promise;
        const p=await doc.getPage(page);
        if(stale) return;
        const base=p.getViewport({scale:1});
        const viewport=p.getViewport({scale:1800/Math.max(base.width,base.height)});
        target.width=Math.ceil(viewport.width);
        target.height=Math.ceil(viewport.height);
        await p.render({canvas:target,canvasContext:target.getContext('2d'),viewport}).promise;
      }else{
        const image=await createImageBitmap(file);
        try {
          if(stale) return;
          const scale=Math.min(1,1800/Math.max(image.width,image.height));
          target.width=image.width*scale;
          target.height=image.height*scale;
          target.getContext('2d').drawImage(image,0,0,target.width,target.height);
        }finally{image.close();}
      }
      if(!stale)setMessage('');
    }
    draw().catch(()=>{if(!stale)setMessage('Preview unavailable. Download the original or read the source text below.');});
    return ()=>{stale=true;void task?.destroy();};
  },[record.id,page,workspace]);
  return <div className="source-preview">
    {record.units>1 && <div className="pair-pages"><button disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</button>Page {page} / {record.units}<button disabled={page>=record.units} onClick={()=>setPage(page+1)}>Next</button></div>}
    {message && <p role="status">{message}</p>}
    <canvas key={page} hidden={!!message} ref={canvas} aria-label={'Original page '+page}/>
  </div>;
}
