import { createDispatcher, scheduleQueue } from './dispatch.mjs';
import { MAX_BATCH, MAX_BYTES } from './upload.mjs';
import { documentSummary, listDocuments, newDocument, revise, transitioned } from './workspace.mjs';

function request(operation) {
  return new Promise((resolve, reject) => {
    operation.onsuccess = () => resolve(operation.result);
    operation.onerror = () => reject(operation.error);
  });
}

async function storage() {
  const open = indexedDB.open('ledgerlens-workspace', 1);
  open.onupgradeneeded = () => {
    open.result.createObjectStore('records', { keyPath: 'id' });
    open.result.createObjectStore('sources');
  };
  return request(open);
}

export async function browserWorkspace(notify) {
  const db = await storage();
  const channel = new BroadcastChannel('ledgerlens-notify');
  const all = () => request(db.transaction('records').objectStore('records').getAll());
  const source = id => request(db.transaction('sources').objectStore('sources').get(id));
  async function save(record) {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(['records'], 'readwrite');
      transaction.objectStore('records').put(record);
      transaction.oncomplete = () => { notify(); channel.postMessage(false); resolve(record); };
      transaction.onabort = () => reject(transaction.error ?? new Error('This browser could not save your document.'));
    });
  }
  let receive;
  const dispatch = createDispatcher(
    () => new Worker(new URL('./browser-worker.mjs', import.meta.url), { type: 'module' }),
    async (job, progress) => (await import('./browser-runtime.mjs')).extractFile(job, progress),
    event => receive(event.data),
  );

  async function processOne(queued) {
    const file = await source(queued.id);
    if (!file) {
      await save(transitioned(queued, { status: 'failed', error: 'Upload the original file again.' }, 'Source unavailable'));
      return;
    }
    let active = await save(transitioned(queued, { status: 'processing', progress: 1 }, 'Processing started'));
    // Serialize progress writes before committing the final extraction.
    let writes = Promise.resolve();
    const result = await new Promise(resolve => {
      receive = data => {
        if (data.progress === undefined) return resolve(data);
        writes = writes.then(async () => {
          if (data.progress - active.progress >= 8) active = await save({ ...active, progress: data.progress });
        }).catch(console.error);
      };
      dispatch({ id: active.id, name: active.name, file });
    });
    await writes;
    const complete = result.error
      ? transitioned(active, { status: 'failed', progress: 100, error: result.error }, 'Processing failed')
      : transitioned(active, { ...result.result, status: 'validated', progress: 100, error: null }, 'Extraction finished');
    await save(complete);
  }

  async function drain() {
    const batch = (await all()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    for (let record of batch) {
      // Refresh only unedited, bundled samples saved before line-total parsing was corrected.
      const outdated = record.revision === 2 && !record.validationErrors;
      const incomplete = record.invoices.length === 0 && record.history.at(-1)?.action === 'Refresh sample extraction';
      if (record.demo && record.kind === 'Spreadsheet' && record.status === 'validated' && (outdated || incomplete)) {
        record = await save(transitioned(record, { status: 'queued', progress: 0, invoices: [] }, 'Refresh sample extraction'));
      } else if (record.status === 'processing') record = await save(transitioned(record, { status: 'queued', progress: 0 }, 'Resumed after reopening'));
      if (record.status === 'queued') await processOne(record);
    }
  }
  const kick = scheduleQueue(navigator.locks, drain);
  void kick();
  // An already-open sibling can recover work if the uploading tab closes.
  channel.onmessage = ({ data }) => { notify(); if (data && navigator.locks) void kick(); };
  return {
    mode: 'browser',
    async list(options) { return listDocuments(await all(), options).map(documentSummary); },
    async get(id) { return listDocuments(await all()).find(document => document.id === id); },
    async upload(files, demo = false) {
      if (files.length > MAX_BATCH) throw new Error('Choose up to 12 documents at a time.');
      if (files.reduce((n,f)=>n+f.size,0) > MAX_BYTES * 2) throw new Error('The upload batch is larger than 80 MB.');
      const records = files.map(file => newDocument(file.name, file.size, demo));
      await new Promise((resolve, reject) => {
        const tx = db.transaction(['records', 'sources'], 'readwrite');
        for (const [index, file] of files.entries()) {
          tx.objectStore('records').add(records[index]);
          tx.objectStore('sources').add(file, records[index].id);
        }
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error ?? new Error('The batch could not be saved.'));
      });
      notify();
      void kick();
      channel.postMessage('updated');
    },
    async correct(id, index, changes, revision) {
      const current = (await all()).find(document => document.id === id);
      if (!current) throw new Error('Document not found.');
      const updated = revise(current, index, changes, revision);
      await new Promise((resolve, reject) => {
        const transaction = db.transaction('records', 'readwrite');
        const records = transaction.objectStore('records');
        const get = records.get(id);
        let conflict = false;
        get.onsuccess = () => {
          if (get.result?.revision !== revision) { conflict = true; transaction.abort(); return; }
          records.put(updated);
        };
        transaction.oncomplete = resolve;
        transaction.onabort = () => reject(new Error(conflict ? 'This document has changed. Reopen it and try again.' : 'The correction could not be saved.'));
      });
      notify();
      channel.postMessage(false);
    },
    async retry(id) {
      const current = (await all()).find(document => document.id === id);
      if (!current || current.status !== 'failed') throw new Error('Only failed documents can be reprocessed.');
      await save(transitioned(current, { status: 'queued', progress: 0, error: null }, 'Reprocessing queued'));
      void kick();
      channel.postMessage('updated');
    },
    async file(id) {
      const file = await source(id);
      if (!file) throw new Error('Source file unavailable.');
      return file;
    },
  };
}
