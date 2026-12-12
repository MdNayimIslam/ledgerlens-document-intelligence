import express from 'express';
import multer from 'multer';
import { DatabaseSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_BATCH, MAX_BYTES } from '../src/processing.mjs';
import { documentSummary, listDocuments, newDocument, revise, transitioned } from '../src/workspace.mjs';

export function createWorkspace({ database = path.resolve('data/ledgerlens.sqlite') } = {}) {
  if (database !== ':memory:') mkdirSync(path.dirname(database), { recursive: true });
  const db = new DatabaseSync(database);
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  const records = db.prepare('SELECT payload FROM document ORDER BY created_at DESC');
  const one = db.prepare('SELECT payload FROM document WHERE id = ?');
  const raw = db.prepare('SELECT source FROM document WHERE id = ?');
  const queued = db.prepare("SELECT payload FROM document WHERE status = 'queued' ORDER BY created_at ASC LIMIT 1");
  const update = db.prepare('UPDATE document SET payload = ? WHERE id = ?');
  const insert = db.prepare('INSERT INTO document (id, payload, source) VALUES (?, ?, ?)');
  const get = id => { const row = one.get(id); return row && JSON.parse(row.payload); };
  const all = () => records.all().map(row => JSON.parse(row.payload));
  const save = document => update.run(JSON.stringify(document), document.id);
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    if (!['localhost','127.0.0.1','[::1]'].includes(req.hostname)) return res.status(403).json({error:'Local host only.'});
    if (req.get('Sec-Fetch-Site') === 'cross-site') return res.status(403).json({ error: 'Cross-site workspace requests are disabled.' });
    if (req.get('Origin')) {
      try {
        const origin = new URL(req.get('Origin'));
        if (!['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname)) return res.status(403).json({ error: 'The local API accepts local origins only.' });
      } catch { return res.status(403).json({ error: 'Invalid origin.' }); }
    }
    next();
  });
  app.use('/api', express.json({ limit: '2mb' }));
  const upload = multer({ storage: multer.memoryStorage(), limits: { files: MAX_BATCH, fileSize: MAX_BYTES, fields: 1 } }).array('documents', MAX_BATCH);

  let worker;
  let active;
  let closing = false;
  function wake() {
    if (active || closing) return;
    const job = queued.get();
    if (!job) return;
    const record = JSON.parse(job.payload);
    active = transitioned(record, { status: 'processing', progress: 1 }, 'Processing started');
    save(active);
    if (!worker) {
      worker = new Worker(new URL('./document-worker.mjs', import.meta.url));
      worker.on('message', data => {
        if (active?.id !== data.id || closing) return;
        if (data.progress !== undefined) {
          if (data.progress - active.progress >= 8) {
            active = { ...active, progress: data.progress };
            save(active);
          }
          return;
        }
        save(data.error
          ? transitioned(active, { status: 'failed', progress: 100, error: data.error }, 'Processing failed')
          : transitioned(active, { ...data.result, status: 'validated', progress: 100, error: null }, 'Extraction finished'));
        active = null;
        wake();
      });
      worker.on('exit', () => {
        worker = null;
        if (closing) return;
        if (active) save(transitioned(active, { status: 'failed', error: 'The processing worker exited unexpectedly.' }, 'Worker stopped'));
        active = null;
        wake();
      });
      worker.on('error', error => console.error('Document worker:', error.message));
    }
    const bytes = raw.get(record.id).source;
    worker.postMessage({ id: record.id, name: record.name, bytes }, [bytes.buffer]);
  }

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.get('/api/documents', (req, res) => {
    const { q, mode, status } = req.query;
    if ([q, mode, status].some(value => value !== undefined && typeof value !== 'string')) return res.status(400).json({ error: 'Use a single value per filter.' });
    if ((mode && !['keyword','semantic'].includes(mode)) || (status && !['validated','review','queued','processing','failed'].includes(status))) return res.status(400).json({error:'Unknown filter.'});
    res.json(listDocuments(all(), { q: q?.slice(0, 200), mode, status }).map(documentSummary));
  });
  app.get('/api/progress', (_req, res) => {
    res.json(db.prepare(`SELECT id, status, json_extract(payload, '$.progress') AS progress
      FROM document WHERE status IN ('queued', 'processing') ORDER BY created_at`).all());
  });
  app.post('/api/documents', (req,res,next) => {
    if (Number(req.get('Content-Length')) > MAX_BYTES*2 + 65536) return res.status(413).json({error:'Batch is larger than 80 MB.'});
    next();
  }, upload, (req, res) => {
    if (!req.files?.length) return res.status(400).json({ error: 'Select at least one document.' });
    if (req.files.reduce((size, file) => size + file.size, 0) > MAX_BYTES * 2) return res.status(413).json({ error: 'The upload batch is larger than 80 MB.' });
    try {
      const incoming = req.files.map(file => newDocument(file.originalname, file.size, req.body.demo === 'true'));
      db.exec('BEGIN');
      try {
        for (const [index, record] of incoming.entries()) insert.run(record.id, JSON.stringify(record), req.files[index].buffer);
        db.exec('COMMIT');
      } catch (error) { db.exec('ROLLBACK'); throw error; }
      res.status(202).json(incoming.map(documentSummary));
      wake();
    } catch (error) { res.status(400).json({ error: error.message }); }
  });
  app.get('/api/documents/:id', (req, res) => {
    const document = listDocuments(all()).find(record => record.id === req.params.id);
    return document ? res.json(document) : res.status(404).json({ error: 'Document not found.' });
  });
  app.get('/api/documents/:id/source', (req, res) => {
    const document = get(req.params.id);
    if (!document) return res.status(404).json({ error: 'Document not found.' });
    return res.attachment(document.name).type('application/octet-stream').send(Buffer.from(raw.get(document.id).source));
  });
  app.patch('/api/documents/:id/invoices/:index', (req, res) => {
    const previous = get(req.params.id);
    if (!previous) return res.status(404).json({ error: 'Document not found.' });
    const { changes, revision } = req.body ?? {};
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) return res.status(400).json({ error: 'Provide corrected invoice fields.' });
    if (previous.revision !== revision) return res.status(409).json({ error: 'Document changed. Refresh before editing.' });
    try {
      save(revise(previous, Number(req.params.index), changes, revision));
      return res.json(listDocuments(all()).find(record => record.id === previous.id));
    } catch (error) { return res.status(400).json({ error: error.message }); }
  });
  app.post('/api/documents/:id/retry', (req, res) => {
    const previous = get(req.params.id);
    if (!previous) return res.status(404).json({ error: 'Document not found.' });
    if (previous.status !== 'failed') return res.status(409).json({ error: 'Only failed documents can be reprocessed.' });
    save(transitioned(previous, { status: 'queued', progress: 0, error: null }, 'Reprocessing queued'));
    res.status(202).json({ id: previous.id });
    wake();
  });
  app.use('/api', (_req, res) => res.status(404).json({ error: 'API route not found.' }));
  app.use((error, _req, res, _next) => {
    if (error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'A document is larger than 40 MB.' });
    if (error instanceof multer.MulterError) return res.status(400).json({ error: 'Send up to 12 files in the documents field.' });
    console.error(error.message);
    res.status(error.status ?? 500).json({ error: 'Unable to process this request.' });
  });
  const dist = fileURLToPath(new URL('../dist', import.meta.url));
  if (existsSync(dist)) app.use(express.static(dist));
  for (const document of all().filter(item => item.status === 'processing')) {
    save(transitioned(document, { status: 'queued', progress: 0 }, 'Resumed after server restart'));
  }
  wake();
  return {
    app,
    async close() { closing = true; await worker?.terminate(); db.close(); },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const workspace = createWorkspace();
  const port = Number(process.env.PORT || 4174);
  const server = workspace.app.listen(port, '127.0.0.1', () => console.log('LedgerLens available on http://127.0.0.1:' + port));
  process.on('SIGTERM', () => server.close(() => { void workspace.close(); }));
}
