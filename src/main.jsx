import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AlertCircle, ArrowDownToLine, ArrowRight, ArrowUpRight, BadgeCheck, BookOpen, Check,
  ChevronRight, CircleHelp, CircleX, ScanLine, Sun, Moon, Upload, FileCheck2, FileImage, FileSpreadsheet, Files, FileText,
  FolderOpen, GitCompareArrows, LayoutGrid, Plus, RotateCcw, Search, ShieldCheck, Sparkles, X,
} from 'lucide-react';
import { browserWorkspace } from './browser-store.mjs';
import { restWorkspace } from './api-client.mjs';
import { fieldKeys, statusLabels } from './invoice.mjs';
import '@fontsource-variable/inter';
import './styles.css';
import { Compare, money, sourceLabel } from './Compare.jsx';
import { auditWorkbook } from './review.mjs';
const Preview = React.lazy(() => import('./Preview.jsx'));

const nav = [
  { id: 'all', label: 'Documents', icon: LayoutGrid },
  { id: 'review', label: 'Review queue', icon: FileCheck2 },
  { id: 'matches', label: 'Reconciliation', icon: GitCompareArrows },
];
const docIcons = { PDF: FileText, Image: FileImage, Spreadsheet: FileSpreadsheet };
const metrics = [
  { key: 'all', name: 'Total documents', icon: Files, color: 'mint', hint: 'In this workspace' },
  { key: 'validated', name: 'Validated', icon: BadgeCheck, color: 'green', hint: 'Passed validation checks' },
  { key: 'review', name: 'Needs review', icon: AlertCircle, color: 'amber', hint: 'Flagged for manual review' },
  { key: 'failed', name: 'Failed', icon: CircleX, color: 'rose', hint: 'Can be reprocessed' },
];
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
  const closer = useRef(null);
  const drawer = useRef(null);
  const proposed = document?.invoices[index];
  const expectedTotal = proposed?.subtotal != null && proposed.tax != null ?
    (Math.round(proposed.subtotal*100)+Math.round(proposed.tax*100))/100 : null;
  const title = document?.name ?? selection.name;
  const invoice = document?.invoices[index];
  const issues = document?.issues.filter(issue => issue.index === index) ?? [];
  useEffect(() => { closer.current?.focus(); }, []);
  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === 'Escape') close();
      if (event.key !== 'Tab') return;
      const buttons = [...drawer.current.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled)')];
      const first = buttons.at(0);
      const last = buttons.at(-1);
      if (event.shiftKey && globalThis.document.activeElement === first) { event.preventDefault(); last?.focus(); }
      if (!event.shiftKey && globalThis.document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [close]);
  async function update(event) {
    event.preventDefault();
    const ok = await onChange('correct', document.id, index, draft, editorRevision);
    if (ok) { setDraft(null); setSaved(true); }
  }
  return <div className="drawer-overlay" onClick={close}>
    <aside ref={drawer} className="drawer" role="dialog" aria-modal="true" aria-label={'Inspect ' + title} onClick={event => event.stopPropagation()}>
      <header className="drawer-head">
        <div className="drawer-brand"><FileIcon document={document ?? selection} /><div><span>DOCUMENT DETAILS</span><h2>{title}</h2></div></div>
        <button className="icon-button" ref={closer} aria-label="Close details" onClick={close}><X size={21} /></button>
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
          {document.invoices.length > 1 && <label className="select-label">Invoice
            <select disabled={!!draft} value={index} onChange={event => { setIndex(Number(event.target.value)); setDraft(null); setSaved(false); }}>
              {document.invoices.map((entry, position) => <option key={position} value={position}>{entry.number ?? 'Invoice ' + (position + 1)}{document.issues.some(issue=>issue.index===position) ? ' · Review' : ''}</option>)}
            </select></label>}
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
            {fieldKeys.map(key => <div className="field" key={key}>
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
            {draft && issues.some(i=>i.type==='ocr'||i.type==='prediction') &&
              <label className="confirm-ocr"><input type="checkbox" checked={!!draft.confirmUncertain} onChange={event=>setDraft({...draft,confirmUncertain:event.target.checked})}/> I checked uncertain fields against the original.</label>}
            {draft && <div className="drawer-actions"><button type="button" className="button secondary" onClick={() => setDraft(null)}>Cancel</button><button className="button primary" disabled={busy}>Save corrections</button></div>}
          </form>
          {!draft && <><div className="drawer-section-head"><h3>Line items</h3></div>
          {invoice.items.length ? <div className="drawer-table"><table><thead><tr><th>Description</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
            <tbody>{invoice.items.map((item, position) => <tr key={position}><td>{item.description}</td><td>{item.quantity ?? '–'}</td><td>{item.unitPrice ?? '–'}</td><td>{item.amount ?? '–'}</td></tr>)}</tbody></table></div> : <p className="muted">No line items extracted.</p>}</>}
          <button className="button secondary json-button" onClick={() => download(new Blob([JSON.stringify(document.invoices, null, 2)], { type: 'application/json' }), document.name.replace(/\.[^.]+$/, '') + '.json')}><ArrowDownToLine size={15} /> Export invoice JSON</button>
        </>}
        {tab === 'fields' && !invoice && !document.error && <p className="muted">Fields will appear after processing finishes.</p>}
        {tab === 'source' && <>
          {invoice && (document.kind==='PDF'||/\.(jpe?g|png)$/i.test(document.name)) &&
            <React.Suspense fallback={<p className="muted">Loading preview…</p>}><Preview key={index} workspace={workspace} record={document} initialPage={invoice.source?.firstPage ?? 1}/></React.Suspense>}
          <h3 className="raw-title">Extracted text</h3><pre className="source-text">{document.text || 'Extracted text is not available yet.'}</pre></>}
        {tab === 'matches' && (document.matches.length ? <ul className="activity-list">{document.matches.map((match, position) => <li key={position}><GitCompareArrows size={18} /><div><strong>{match.type}</strong><p>{match.name} · {match.number}{match.fields.length ? ' · ' + match.fields.join(', ') : ''}</p></div></li>)}</ul> : <p className="muted">No matching invoice numbers in the workspace.</p>)}
        {tab === 'history' && <ol className="activity-list">{[...document.history].reverse().map((entry, position) => <li key={position}><span className="activity-dot" /><div><strong>{entry.action}</strong>{entry.changes?.map(c=><p key={c.field}>{c.field} · {c.before ?? '—'} → {c.after ?? '—'}</p>)}<p>{new Date(entry.time).toLocaleString()}</p></div></li>)}</ol>}
      </>}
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
  const [dragging, setDragging] = useState(false);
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

  const processing = documents.filter(document => document.status === 'queued' || document.status === 'processing').length;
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
      workspace.list({ q: query, mode }).then(result => { if (!dead) setHits(result); }).catch(error => { if (!dead) setError(error.message); });
    }, 170);
    return () => { dead = true; clearTimeout(timer); };
  }, [workspace, query, mode, revision]);
  useEffect(() => {
    if (!selection || !workspace) return;
    let dead = false;
    workspace.get(selection.id).then(result => { if (!dead) setDetail(result); }).catch(error => { if (!dead) setDetailError(error.message); });
    return () => { dead = true; };
  }, [selection, workspace, revision]);

  const selected = (hits ?? documents).filter(document => (page !== 'matches' || document.matches.length) && (filter === 'all' || document.status === filter));
  const counts = { all: documents.length, validated: 0, review: 0, failed: 0 };
  for (const document of documents) if (document.status in counts) counts[document.status] += 1;
  function navigate(next) {
    setPage(next);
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
          <button className="button primary upload-button" onClick={() => input.current.click()} disabled={!workspace || busy}><Upload size={17} /> Upload documents</button>
        </div>
      </div>
        <input className="visually-hidden" ref={input} type="file" aria-label="Choose documents" multiple accept={accept} onChange={event => { void upload([...event.target.files]); event.target.value = ''; }} />
        {help && <div className="help-panel"><BookOpen size={21} /><div><strong>Process your first batch</strong><p>Load fictional samples or upload invoices. Open any row to inspect extracted fields, review discrepancies, correct a value or download JSON. Use Concept search for related terms. Try OCR loads two synthetic scans. Open Reconciliation for a side-by-side comparison or export the current selection as an Excel audit workbook. <a href="/walkthrough.mp4" target="_blank" rel="noreferrer">Watch the 46-second walkthrough</a>.</p></div><button className="icon-button" onClick={() => setHelp(false)} aria-label="Close guide"><X size={19} /></button></div>}
        {page === 'all' && <div className="cards">{metrics.map(({ key, name, icon: Icon, color, hint }) => <button className={'metric ' + color} title={hint} aria-pressed={filter===key} key={key} onClick={() => setFilter(filter===key?'all':key)}>
          <span className="metric-icon"><Icon size={23} /></span><span className="metric-name">{name}</span><strong>{counts[key]}</strong></button>)}</div>}
        {page === 'all' && <div className={'dropzone ' + (dragging ? 'dragging' : '')} onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false); }}
          onDrop={event => { event.preventDefault(); setDragging(false); void upload([...event.dataTransfer.files]); }}>
          <svg className="waves" aria-hidden="true" viewBox="0 0 1160 138" preserveAspectRatio="none">
            {Array.from({length:25},(_,i)=><path key={i} d={`M 390 ${172+i*3} C 830 ${186-i*10} 855 ${-180+i*16} 1210 ${78-i*6}`}/>)}
          </svg>
          <img src="/folder.svg" width="162" height="113" alt="" className="folder"/>
          <div className="drop-copy"><strong>{dragging?'Release to upload':'Drop documents here'}</strong><p>PDF, JPG, PNG, TIFF, XLSX, XLS or CSV</p>
          <small>Up to 12 files · 40 MB each · 80 MB per batch</small></div>
          <button className="button secondary browse" onClick={() => input.current.click()} disabled={!workspace || busy}>Browse files <ArrowRight size={15} /></button>
        </div>}
        {error && <p className="notification error" role="alert"><AlertCircle size={17} /> {error}<button className="icon-button" onClick={() => setError('')} aria-label="Dismiss error"><X size={16} /></button></p>}
        {(banner || processing > 0) && <div className="notification" role="status"><span className={processing ? 'processing-dot' : 'complete-dot'} />{processing ? processing + (processing === 1 ? ' document processing' : ' documents in the queue') : banner}<button className="icon-button" onClick={() => setBanner('')} aria-label="Dismiss status"><X size={16} /></button></div>}
        {page==='matches' ? <>
          {documents.length>0 && <div className="batch-actions"><span>{invoices} invoice records in matching documents</span>{exportButton}</div>}
          <Compare documents={documents} show={show}/></> : <section className="table-card" aria-label="Document overview">
          <div className="table-heading"><div className="table-label"><div><h2>{page === 'review' ? 'Flagged documents' : 'Documents'}</h2><span>{selected.length}</span></div>
            {documents.length>0 && <p>{invoices} invoice {invoices===1?'record':'records'} · {scans} OCR {scans===1?'page':'pages'}</p>}</div>
            <div className="table-tools"><label className="search"><Search size={17} /><input type="search" aria-label="Search documents" placeholder="Search documents…" value={query} maxLength={200} onChange={event => { if (!event.target.value) setHits(null); setQuery(event.target.value); }} /></label>
              <select aria-label="Search mode" value={mode} onChange={event => setMode(event.target.value)}><option value="keyword">Keyword</option><option value="semantic">Concept</option></select>
              {page === 'all' && <select aria-label="Status filter" value={filter} onChange={event => setFilter(event.target.value)}><option value="all">All statuses</option><option value="validated">Validated</option><option value="review">Needs review</option><option value="failed">Failed</option><option value="processing">Processing</option><option value="queued">Queued</option></select>}{exportButton}</div>
          </div>
          <div className="table-scroll"><table><thead><tr><th>Document</th><th>Invoice ID</th><th>Total</th><th>Status</th><th>Added</th><th aria-label="Details"></th></tr></thead>
            <tbody>{selected.map(document => <tr key={document.id} onClick={() => show(document)}>
              <td><button className="document-button" onClick={event => { event.stopPropagation(); show(document); }}><FileIcon document={document} /><span><strong>{document.name}</strong><small>{document.kind} · {formatBytes(document.size)}{document.demo ? ' · Sample' : ''}</small></span></button></td>
              <td className="mono">{document.invoices[0]?.number ?? '—'}{document.invoices.length > 1 ? ' +' + (document.invoices.length - 1) : ''}</td>
              <td className="mono">{document.invoices.length===1 ? money(document.invoices[0].total,document.invoices[0].currency) : document.invoices.length ? 'Multiple' : '—'}</td><td><Status document={document} /></td><td className="date-cell">{formatDate(document.createdAt)}</td><td><ChevronRight size={16} /></td>
            </tr>)}</tbody>
          </table></div>
          {!selected.length && <div className="empty"><span><FolderOpen size={25} /></span><h3>{documents.length || query ? 'No matching documents' : 'Your workspace is ready'}</h3><p>{documents.length || query ? 'Try a different search or filter.' : 'Upload a batch or explore with sample invoices.'}</p>
            {!documents.length && !query && <button className="button secondary" onClick={()=>demo()} disabled={!workspace || busy}><Sparkles size={15} /> Load sample batch</button>}</div>}
        </section>}
        <footer><span className="privacy"><ShieldCheck size={15}/>{api ? 'Local API workspace · Stored on this computer' : 'Private workspace · Files stay on this device'}</span><button onClick={() => { setHelp(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Workspace guide <ArrowUpRight size={13} /></button></footer>
      </main>
    {selection && <Inspector workspace={workspace} key={selection.id} document={detail} selection={selection} close={close} onChange={change} error={detailError} busy={busy} />}
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
