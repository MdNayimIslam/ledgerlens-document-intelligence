import { InvoicePicker } from './InvoicePicker.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AlertCircle, ArrowDownToLine, ArrowUpRight, ArrowUpDown, ArrowDown, ArrowUp, ChevronLeft, BookOpen, Check,
  ChevronRight, CircleHelp, ScanLine, Sun, Moon, Upload, FileCheck2, FileImage, FileSpreadsheet, FileText,
  FolderOpen, GitCompareArrows, LayoutGrid, Plus, RotateCcw, Search, ShieldCheck, Sparkles, X,
} from 'lucide-react';
import { browserWorkspace } from './browser-store.mjs';
import { restWorkspace } from './api-client.mjs';
import { fieldKeys, statusLabels } from './invoice.mjs';
import '@fontsource-variable/inter';
import './styles.css';
import './workbench.css';
import { Overview } from './Overview.jsx';
import { Evidence } from './Evidence.jsx';
import { libraryRows, paginate, overview } from './library.mjs';
import { Compare, money, sourceLabel } from './Compare.jsx';
import { auditWorkbook } from './review.mjs';


const nav = [
  { id: 'all', label: 'Documents', icon: LayoutGrid },
  { id: 'review', label: 'Review queue', icon: FileCheck2 },
  { id: 'matches', label: 'Reconciliation', icon: GitCompareArrows },
];
const docIcons = { PDF: FileText, Image: FileImage, Spreadsheet: FileSpreadsheet };
const labels = { number: 'Invoice number', date: 'Invoice date', supplier: 'Supplier', customer: 'Customer', subtotal: 'Subtotal', tax: 'Tax', total: 'Total', currency: 'Currency' };
const seedFiles = [
  'northstar-INV-1048.pdf', 'studio-INV-1049.pdf', 'october-register.xlsx',
  'harbour-INV-1051.pdf', 'beryl-INV-1052.csv',
];
const accept = '.pdf,.jpg,.jpeg,.png,.tiff,.tif,.xls,.xlsx,.csv';
const formatDate = iso => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const formatBytes = size => size < 1024 ? size + ' B' : size < 1048576 ? (size / 1024).toFixed(0) + ' KB' : (size / 1048576).toFixed(1) + ' MB';

function Status({ document }) {
  const active = document.status === 'processing' || document.status === 'queued';
  return <span className={'status ' + document.status}><span />{statusLabels[document.status]}{active && document.progress ? ' ' + document.progress + '%' : ''}</span>;
}

function FileIcon({ document }) {
  const Icon = docIcons[document.kind] ?? FileText;
  return <span className={'file-icon ' + document.kind.toLowerCase()}><Icon size={17} /></span>;
}

function Inspector({ workspace, document, selection, close, onChange, error, busy }) {
  const [tab, setTab] = useState('fields');
  useEffect(() => {
    const old = globalThis.document.body.style.overflow;
    globalThis.document.body.style.overflow='hidden';
    return ()=>{globalThis.document.body.style.overflow=old;};
  }, []);
  const [index, setIndex] = useState(selection.startIndex ?? 0);
  const [draft, setDraft] = useState(null);
  const [editorRevision, setEditorRevision] = useState(null);
  const [saved, setSaved] = useState(false);
  const [wide,setWide] = useState(()=>matchMedia('(min-width:1000px)').matches);
  useEffect(()=>{
    const media=matchMedia('(min-width:1000px)');
    const sync=()=>setWide(media.matches);
    media.addEventListener('change',sync);
    return ()=>media.removeEventListener('change',sync);
  },[]);
  function requestClose(){
    if(busy)return;
    if(draft && !window.confirm('Discard unsaved invoice edits?'))return;
    close();
  }
  const closer = useRef(null);
  const drawer = useRef(null);
  const proposed = document?.invoices[index];
  const expectedTotal = proposed?.subtotal != null && proposed.tax != null ?
    (Math.round(proposed.subtotal*100)+Math.round(proposed.tax*100))/100 : null;
  const title = document?.name ?? selection.name;
  const invoice = document?.invoices[index];
  const issues = document?.issues.filter(issue => issue.index === index) ?? [];
  useEffect(() => {
    const previous = globalThis.document.activeElement;
    closer.current?.focus();
    return ()=>previous?.focus?.({preventScroll:true});
  }, []);
  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === 'Escape') requestClose();
      if (event.key !== 'Tab') return;
      const buttons = [...drawer.current.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled)')];
      const first = buttons.at(0);
      const last = buttons.at(-1);
      if (event.shiftKey && globalThis.document.activeElement === first) { event.preventDefault(); last?.focus(); }
      if (!event.shiftKey && globalThis.document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [close,draft,busy]);
  async function update(event) {
    event.preventDefault();
    const ok = await onChange('correct', document.id, index, draft, editorRevision);
    if (ok) { setDraft(null); setSaved(true); }
  }
  const split = wide && !!invoice;
  const proof = invoice && <Evidence workspace={workspace} record={document} invoice={invoice}/>;
  return <div className="drawer-overlay" onClick={requestClose}>
    <aside ref={drawer} className={'drawer'+(split?' split':'')} role="dialog" aria-modal="true" aria-label={'Inspect ' + title} onClick={event => event.stopPropagation()}>
      {split && proof}
      <div className="details-column">
      <header className="drawer-head">
        <div className="drawer-brand"><FileIcon document={document ?? selection} /><div><span>DOCUMENT DETAILS</span><h2>{title}</h2></div></div>
        <button className="icon-button" ref={closer} aria-label="Close details" onClick={requestClose}><X size={21} /></button>
      </header>
      {document && <>
        <div className="drawer-meta"><Status document={document} /><span>{formatBytes(document.size)}</span>
          <button className="text-button" onClick={() => onChange('download', document.id, document.name)}><ArrowDownToLine size={15} /> Original file</button>
        </div>
        {document.error && <div className="notice warning"><AlertCircle size={17} /><div><strong>Processing failed</strong><p>{document.error}</p></div>
          <button onClick={() => onChange('retry', document.id)} className="button secondary" disabled={busy}><RotateCcw size={14} /> Retry</button></div>}
        <div className="tabs">
          {[['fields', 'Invoice fields'], ['source', 'Source'], ['matches', 'Matches'], ['history', 'History']].map(([key, label]) =>
            <button key={key} className={tab === key ? 'current' : ''} onClick={() => setTab(key)}>{label}</button>)}
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {invoice && <div className="provenance"><span>{sourceLabel(invoice) || document.kind}</span>
          {invoice.ocrConfidence != null && <span>OCR confidence {invoice.ocrConfidence}%</span>}
          {document.processingMs != null && <span>{document.processingMs.toLocaleString()} ms per file</span>}</div>}
        {tab === 'fields' && invoice && <>
          {document.invoices.length > 1 && <InvoicePicker record={document} index={index} disabled={!!draft} choose={i=>{setIndex(i);setSaved(false);}}/>}
          {issues.length > 0 && <section className="notice warning"><AlertCircle size={19} /><div><strong>{issues.length} validation {issues.length === 1 ? 'issue' : 'issues'}</strong>
            <ul>{issues.map((issue, position) => <li key={position}>{issue.message}</li>)}</ul></div></section>}
          {expectedTotal !== null && invoice.total !== expectedTotal && <div className="suggest">
            <div><small>Subtotal + tax</small><strong>{money(expectedTotal,invoice.currency)}</strong></div>
            <button type="button" className="button secondary" onClick={()=>{
              setSaved(false);
              if(!draft)setEditorRevision(document.revision);
              setDraft({...(draft ?? { ...Object.fromEntries(fieldKeys.map(key=>[key, invoice[key] ?? ''])),items:invoice.items }),total:String(expectedTotal)});
            }} disabled={!!draft}>Review calculated total</button></div>}
          {saved && <p className="saved-message" role="status"><Check size={16} /> Correction saved and validation rerun.</p>}
          <div className="drawer-section-head"><h3>Extracted information</h3>
            {!draft && <button className="button secondary" onClick={() => { setSaved(false); setEditorRevision(document.revision); setDraft({ ...Object.fromEntries(fieldKeys.map(key => [key, invoice[key] ?? ''])), items: invoice.items }); }}>Correct fields</button>}
          </div>
          <form className="field-list" onSubmit={update}>
            {fieldKeys.map(key => <div className={'field'+(issues.some(i=>i.field===key)?' check-field':'')} key={key}>
              <label htmlFor={'invoice-' + key}>{labels[key]}</label>
              {draft ? <input id={'invoice-' + key} value={draft[key]} onChange={event => setDraft(previous => ({ ...previous, [key]: event.target.value }))}
                placeholder={key === 'date' ? 'YYYY-MM-DD' : 'Missing'} /> :
                <div><strong className={invoice[key] === null ? 'missing' : ''}>{invoice[key] ?? 'Needs verification'}</strong>
                  {invoice.evidence[key] && <small title={invoice.evidence[key]}>{invoice.evidence[key]}</small>}</div>}
            </div>)}
            {draft && <section className="item-editor">
              <div className="drawer-section-head"><h3>Line items</h3>
                <button type="button" className="text-button" onClick={() => setDraft({ ...draft, items: [...draft.items, { description: '', quantity: '', unitPrice: '', amount: '' }] })}><Plus size={15} /> Add item</button>
              </div>
              {draft.items.map((item, pos) => <fieldset key={pos}>
                <legend>Item {pos + 1}</legend>
                {Object.entries({ description: 'Description', quantity: 'Qty', unitPrice: 'Rate', amount: 'Amount' }).map(([key, label]) =>
                  <label key={key} className="field">{label}<input aria-label={label + ' for item ' + (pos + 1)} value={item[key] ?? ''} onChange={event => {
                    const items = draft.items.map((row, i) => i === pos ? { ...row, [key]: event.target.value } : row);
                    setDraft({ ...draft, items });
                  }} /></label>)}
                <button type="button" aria-label={'Remove item ' + (pos + 1)} className="icon-button" onClick={() => setDraft({ ...draft, items: draft.items.filter((_, i) => i !== pos) })}><X size={16}/></button>
              </fieldset>)}
            </section>}
            {draft && (issues.some(i=>i.type==='ocr'||i.type==='prediction') || (invoice.repeatedRows?.length > 0 && !invoice.rowsVerified)) &&
              <label className="confirm-ocr"><input type="checkbox" checked={!!draft.confirmUncertain} onChange={event=>setDraft({...draft,confirmUncertain:event.target.checked})}/> I checked the flagged fields and line items against the original.</label>}
            {draft && <div className="drawer-actions"><button type="button" className="button secondary" onClick={() => setDraft(null)}>Cancel</button><button className="button primary" disabled={busy}>Save corrections</button></div>}
          </form>
          {!draft && <><div className="drawer-section-head"><h3>Line items</h3></div>
          {invoice.items.length ? <div className="drawer-table"><table><thead><tr><th>Description</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
            <tbody>{invoice.items.map((item, position) => <tr key={position}><td>{item.description}</td><td>{item.quantity ?? '–'}</td><td>{item.unitPrice ?? '–'}</td><td>{item.amount ?? '–'}</td></tr>)}</tbody></table></div> : <p className="muted">No line items extracted.</p>}</>}
          <button className="button secondary json-button" onClick={() => download(new Blob([JSON.stringify(document.invoices, null, 2)], { type: 'application/json' }), document.name.replace(/\.[^.]+$/, '') + '.json')}><ArrowDownToLine size={15} /> Export invoice JSON</button>
        </>}
        {tab === 'fields' && !invoice && !document.error && <p className="muted">Fields will appear after processing finishes.</p>}
        {tab === 'source' && <>
          {!split && proof}
          <h3 className="raw-title">Extracted text</h3><pre className="source-text">{document.text || 'Extracted text is not available yet.'}</pre></>}
        {tab === 'matches' && (document.matches.length ? <ul className="activity-list">{document.matches.map((match, position) => <li key={position}><GitCompareArrows size={18} /><div><strong>{match.type}</strong><p>{match.name} · {match.number}{match.fields.length ? ' · ' + match.fields.join(', ') : ''}</p></div></li>)}</ul> : <p className="muted">No matching invoice numbers in the workspace.</p>)}
        {tab === 'history' && <ol className="activity-list">{[...document.history].reverse().map((entry, position) => <li key={position}><span className="activity-dot" /><div><strong>{entry.action}</strong>{entry.changes?.map(c=><p key={c.field}>{c.field} · {c.before ?? '—'} → {c.after ?? '—'}</p>)}<p>{new Date(entry.time).toLocaleString()}</p></div></li>)}</ol>}
      </>}
      </div>
    </aside>
  </div>;
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 20_000);
}

function App() {
  const [workspace, setWorkspace] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [hits, setHits] = useState(null);
  const [selection, setSelection] = useState(null);
  const [detail, setDetail] = useState(null);
  const [page, setPage] = useState('all');
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState('keyword');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [banner, setBanner] = useState('');
  const [kind,setKind] = useState('all');
  const [order,setOrder] = useState({sort:'',descending:false});
  const [sheet,setSheet] = useState(1);
  const library = useRef(null);
  useEffect(()=>setSheet(1),[kind,query,filter,order,mode,page]);
  const [help, setHelp] = useState(false);
  const [exporting,setExporting]=useState(false);
  const [dark, setDark] = useState(() => {
    try { return localStorage.getItem('ledgerlens-theme') === 'dark'; } catch { return false; }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]').content = dark ? '#10131a' : '#f6f8fc';
    try { localStorage.setItem('ledgerlens-theme', dark ? 'dark' : 'light'); } catch { /* Temporary session */ }
  }, [dark]);
  const [revision, refresh] = useState(0);
  const input = useRef(null);
  useEffect(() => {
    const notify = () => refresh(value => value + 1);
    const configure = async () => {
      if (import.meta.env.DEV || import.meta.env.VITE_LOCAL_API === 'true') {
        const health = await fetch('/api/health').then(response => response.json()).catch(() => null);
        if (health?.ok) return restWorkspace(notify);
      }
      return browserWorkspace(notify);
    };
    configure().then(setWorkspace).catch(error => setError(error.message));
  }, []);

  const counts=overview(documents);
  const processing=counts.active;
  useEffect(() => {
    if (!workspace || workspace.mode !== 'api' || !processing) return;
    let stopped = false;
    let pending = false;
    const handle = setInterval(async () => {
      if (pending) return;
      pending = true;
      try {
        const jobs = await workspace.progress();
        if (stopped) return;
        if (jobs.length !== processing || selection || query) refresh(value => value+1);
        else {
          const byId = new Map(jobs.map(job => [job.id,job]));
          setDocuments(current => current.map(doc=>byId.has(doc.id)?{...doc,...byId.get(doc.id)}:doc));
        }
      } catch { if(!stopped) refresh(value=>value+1); }
      finally { pending = false; }
    }, 950);
    return () => {stopped = true;clearInterval(handle);};
  }, [workspace, processing, selection, query]);
  useEffect(() => {
    if (!workspace) return;
    let dead = false;
    workspace.list().then(result => { if (!dead) setDocuments(result); }).catch(error => { if (!dead) setError(error.message); });
    return () => { dead = true; };
  }, [workspace, revision]);
  useEffect(() => {
    if (!query.trim() || !workspace) { setHits(null); return; }
    let dead = false;
    const timer = setTimeout(() => {
      workspace.list({ q: query, mode }).then(rows => {
        if (!dead) setHits({query, mode, revision, rows});
      }).catch(error => {
        if (!dead) {
          setHits({query, mode, revision, rows:[], failed:true});
          setError(error.message);
        }
      });
    }, 170);
    return () => { dead = true; clearTimeout(timer); };
  }, [workspace, query, mode, revision]);
  useEffect(() => {
    if (!selection || !workspace) return;
    let dead = false;
    workspace.get(selection.id).then(result => { if (!dead) setDetail(result); }).catch(error => { if (!dead) setDetailError(error.message); });
    return () => { dead = true; };
  }, [selection, workspace, revision]);

  // A pending search must never export the previous query or the entire library.
  const searching = !!query.trim() && (hits?.query !== query || hits.mode !== mode || hits.revision !== revision);
  const results = !query.trim() ? documents : searching ? [] : hits.rows;
  const selected = page==='matches' ? documents.filter(doc=>doc.matches.length) :
    libraryRows(results, {status:filter,kind,...order});
  const {current,pages,start,visible}=paginate(selected,sheet);
  function turnPage(n) {
    setSheet(n);
    library.current?.scrollIntoView({block:'start'});
  }
  function sortBy(key) {
    setOrder(old=>old.sort!==key ? {sort:key,descending:key==='createdAt'} :
      old.descending===(key==='createdAt') ? {sort:key,descending:!old.descending} : {sort:'',descending:false});
  }
  function clearSearch() {
    setKind('all'); setFilter(page==='review'?'review':'all'); setQuery(''); setHits(null);
    setOrder({sort:'',descending:false}); setSheet(1);
  }
  function navigate(next) {
    setPage(next);
    setKind('all'); setSheet(1); setOrder({sort:'',descending:false});
    setFilter(next === 'review' ? 'review' : 'all');
    setHits(null);
    setQuery('');

  }

  async function upload(files, demo = false) {
    if (!workspace || busy || !files.length) return;
    setError('');
    setBanner('');
    setBusy(true);
    try {
      await workspace.upload(files, demo);
      navigate('all');
      setBanner(files.length + (files.length === 1 ? ' document added' : ' documents added'));
    } catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }

  async function demo(ocr=false) {
    const remaining = (ocr ? ['vista-faded-scan.png','quay-scanned.pdf'] : seedFiles).filter(name => !documents.some(doc => doc.demo && doc.name === name));
    if (!remaining.length) {
      navigate('all');
      setBanner('Sample documents are already in your workspace.');
      return;
    }
    setBusy(true);
    let files;
    try {
      files = await Promise.all(remaining.map(async name => {
        const response = await fetch('/samples/' + name);
        if (!response.ok || response.headers.get('Content-Type')?.includes('text/html')) throw new Error('A sample file could not be loaded.');
        return new File([await response.blob()], name);
      }));
    } catch (error) { setError(error.message); }
    finally { setBusy(false); }
    if (files) await upload(files, true);
  }

  async function change(action, ...values) {
    setDetailError('');
    setBusy(true);
    try {
      if (action === 'download') download(await workspace.file(values[0]), values[1]);
      else await workspace[action](...values);
      return true;
    } catch (error) { setDetailError(error.message); return false; }
    finally { setBusy(false); }
  }

  function show(document, startIndex) {
    const firstIssue = document.issues[0]?.index;
    setDetail(null); setSelection({...document,startIndex:startIndex ?? firstIssue ?? 0}); setDetailError(''); }
  function close() { setDetail(null); setSelection(null); setDetailError(''); }
  const heading = nav.find(item => item.id === page)?.label;

  const api = workspace?.mode === 'api';
  const actionText = dark ? 'Switch to light mode' : 'Switch to dark mode';
  const invoices = selected.reduce((n,d)=>n+d.invoices.length,0);
  const scans = selected.reduce((n,d)=>n+(d.ocrPages ?? 0),0);
  const exportButton = documents.length > 0 && <button className="button secondary export-button"
    disabled={exporting || !selected.length || processing>0} onClick={async ()=>{
      setExporting(true);
      try {download(new Blob([await auditWorkbook(selected)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'LedgerLens-audit.xlsx');}
      catch(err){setError('Export failed. Narrow your selection and retry.');}
      finally {setExporting(false);}
    }}><ArrowDownToLine size={16}/>{exporting ? 'Exporting…' : page==='matches' ? 'Export all matches XLSX' : 'Export audit XLSX'}</button>;
  return <div className="layout">
    <header className="topbar">
      <div className="bar-inner">
        <button className="brand" onClick={() => navigate('all')}><img src="/mark.svg" width="36" height="36" alt=""/>LedgerLens</button>
        <nav aria-label="Workspace">{nav.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => navigate(id)} className={page === id ? 'active' : ''} aria-current={page === id ? 'page' : undefined}>
          <Icon size={17} />{label}{id === 'review' && counts.review > 0 && <span className="nav-count">{counts.review}</span>}</button>)}</nav>
        <div className="utilities">
          <button className="guide-button" aria-label="How it works" aria-expanded={help} title="How it works" onClick={() => setHelp(!help)}><CircleHelp size={19}/><span>How it works</span></button>
          <button className="icon-button theme" aria-label={actionText} title={actionText} onClick={()=>setDark(!dark)}>{dark?<Sun size={19}/>:<Moon size={18}/>}</button>
        </div>
      </div>
    </header>
    <main>
      <div className="title-row"><div><h1>{page === 'all' ? 'Document intelligence' : heading}</h1>
        <p>{page === 'all' ? 'Extract, validate, and reconcile invoices in one workspace.' : page === 'review' ? 'Inspect flagged documents and correct extracted values.' : 'Compare invoices across PDF, images, and spreadsheets.'}</p></div>
        <div className="top-actions">
          <button className="button secondary ocr-demo" onClick={()=>demo(true)} disabled={!workspace||busy}><ScanLine size={17}/>Try OCR</button>
          <button className="button secondary top-demo" onClick={()=>demo()} disabled={!workspace || busy}><Sparkles size={16} /> Load sample batch</button>
          {page!=='all' && <button className="button primary upload-button" onClick={() => input.current.click()} disabled={!workspace || busy}><Upload size={17} /> Upload documents</button>}
        </div>
      </div>
        <input className="visually-hidden" ref={input} type="file" aria-label="Choose documents" multiple accept={accept} onChange={event => { void upload([...event.target.files]); event.target.value = ''; }} />
        {help && <div className="help-panel"><BookOpen size={21}/><div>
          <strong>Review a sample batch</strong>
          <p>Load the sample batch, then open Reconciliation. Compare the PDF and spreadsheet for INV-1049. Verify the total before saving any changes. Use Try OCR to test two scanned documents.</p>
          <p>For a larger test, <a download href="/samples/LL-1000-test.pdf">download 1,000 sample invoices</a> and upload the PDF once. Look for two incorrect totals using Next flagged invoice.</p>
          <p><a href="/walkthrough.mp4" target="_blank" rel="noreferrer">Watch the walkthrough</a></p>
        </div><button className="icon-button" onClick={() => setHelp(false)} aria-label="Close guide"><X size={19}/></button></div>}
        {page==='all' && <Overview counts={counts} filter={filter} setFilter={setFilter} upload={upload} api={api}
          browse={()=>input.current.click()} disabled={!workspace || busy}/>}
        {error && <p className="notification error" role="alert"><AlertCircle size={17} /> {error}<button className="icon-button" onClick={() => setError('')} aria-label="Dismiss error"><X size={16} /></button></p>}
        {(banner || processing > 0) && <div className="notification" role="status"><span className={processing ? 'processing-dot' : 'complete-dot'} />{processing ? processing + (processing === 1 ? ' document processing' : ' documents in the queue') : banner}<button className="icon-button" onClick={() => setBanner('')} aria-label="Dismiss status"><X size={16} /></button></div>}
        {page==='matches' ? <>
          {documents.length>0 && <div className="batch-actions"><span>{invoices} invoice records in matching documents</span>{exportButton}</div>}
          <Compare documents={documents} show={show}/></> : <section ref={library} className="table-card" aria-label="Document overview">
          <div className="table-heading"><div className="table-label"><div><h2>{page === 'review' ? 'Flagged documents' : 'Documents'}</h2><span>{selected.length}</span></div>
            {documents.length>0 && <p>{invoices} invoice {invoices===1?'record':'records'} · {scans} OCR {scans===1?'page':'pages'}</p>}</div>
            <div className="table-tools"><label className="search"><Search size={17} /><input type="search" aria-label="Search documents" placeholder="Search documents…" value={query} maxLength={200} onChange={event => { if (!event.target.value) setHits(null); setQuery(event.target.value); }} /></label>
              <select aria-label="Search mode" value={mode} onChange={event => setMode(event.target.value)}><option value="keyword">Keyword</option><option value="semantic">Concept</option></select>
              <select aria-label="File format" value={kind} onChange={event=>setKind(event.target.value)}><option value="all">All formats</option><option>PDF</option><option>Image</option><option>Spreadsheet</option></select>
              {page === 'all' && <select aria-label="Status filter" value={filter} onChange={event => setFilter(event.target.value)}><option value="all">All statuses</option><option value="validated">Validated</option><option value="review">Needs review</option><option value="failed">Failed</option><option value="active">In progress</option><option value="processing">Processing</option><option value="queued">Queued</option></select>}{exportButton}</div>
          </div>
          <div className="sort-tools">
            <select aria-label="Sort documents" value={order.sort?order.sort+'-'+Number(order.descending):''} onChange={event=>{
              const [sort,direction]=event.target.value.split('-');setOrder({sort,descending:direction==='1'});
            }}>
              <option value="">Default order</option><option value="name-0">Name A–Z</option><option value="name-1">Name Z–A</option>
              <option value="createdAt-1">Newest first</option><option value="createdAt-0">Oldest first</option>
              <option value="number-0">Invoice ID ↑</option><option value="number-1">Invoice ID ↓</option>
              <option value="total-0">Total ↑ by currency</option><option value="total-1">Total ↓ by currency</option>
              <option value="status-0">Status A–Z</option><option value="status-1">Status Z–A</option>
            </select>
            {(order.sort||query||kind!=='all'||(page==='all'&&filter!=='all')) && <button className="text-button" onClick={clearSearch}><X size={14}/>Clear filters &amp; sorting</button>}
          </div>
          <div className="table-scroll"><table><thead><tr>{[['name','Document'],['number','Invoice ID'],['total','Total'],['status','Status'],['createdAt','Added']].map(([id,label])=>{
            const active=order.sort===id;
            const Icon=!active?ArrowUpDown:order.descending?ArrowDown:ArrowUp;
            return <th key={id} aria-sort={active?(order.descending?'descending':'ascending'):'none'}>
              <button onClick={()=>sortBy(id)} title={id==='total'?'Sort totals within each currency':'Sort by '+label}>{label}<Icon size={13}/></button>
            </th>;
          })}<th aria-label="Details"></th></tr></thead>
            <tbody>{visible.map(document => <tr key={document.id} onClick={() => show(document)}>
              <td><button className="document-button" onClick={event => { event.stopPropagation(); show(document); }}><FileIcon document={document} /><span><strong>{document.name}</strong><small>{document.kind} · {formatBytes(document.size)}{document.demo ? ' · Sample' : ''}</small></span></button></td>
              <td className="mono">{document.invoices[0]?.number ?? '—'}{document.invoices.length > 1 ? ' +' + (document.invoices.length - 1) : ''}</td>
              <td className="mono">{document.invoices.length===1 ? money(document.invoices[0].total,document.invoices[0].currency) : document.invoices.length ? 'Multiple' : '—'}</td><td><Status document={document} /></td><td className="date-cell">{formatDate(document.createdAt)}</td><td><ChevronRight size={16} /></td>
            </tr>)}</tbody>
          </table></div>
          {pages>1 && <div className="pager"><span>{start+1}–{start+visible.length} of {selected.length}</span>
            <button className="button secondary" disabled={current<=1} onClick={()=>turnPage(current-1)}><ChevronLeft size={15}/> Back</button>
            <button className="button secondary" disabled={current>=pages} onClick={()=>turnPage(current+1)}>Next <ChevronRight size={15}/></button></div>}
          {searching && <div className="empty" role="status">Searching documents…</div>}
          {!searching && !selected.length && <div className="empty"><span><FolderOpen size={25} /></span><h3>{query.trim() && hits?.failed ? 'Search failed' : page==='review' && !counts.review ? 'No documents need review' : documents.length || query ? 'No matching documents' : 'Your workspace is ready'}</h3><p>{page==='review' && !counts.review ? 'New validation issues will appear here.' : documents.length || query ? 'Try a different search or filter.' : 'Upload a batch or explore with sample invoices.'}</p>
            {page==='all' && !documents.length && !query && <button className="button secondary" onClick={()=>demo()} disabled={!workspace || busy}><Sparkles size={15} /> Load sample batch</button>}</div>}
        </section>}
        <footer><span className="privacy"><ShieldCheck size={15}/>{api ? 'Local API workspace · Stored on this computer' : 'Private workspace · Files stay on this device'}</span><button onClick={() => { setHelp(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Workspace guide <ArrowUpRight size={13} /></button></footer>
      </main>
    {selection && <Inspector workspace={workspace} key={selection.id} document={detail} selection={selection} close={close} onChange={change} error={detailError} busy={busy} />}
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
