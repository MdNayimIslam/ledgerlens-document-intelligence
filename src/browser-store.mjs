import { MAX_BATCH, MAX_BYTES } from './processing.mjs';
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
  let worker;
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
  let active;
  let advancing;
  async function next() {
    if (active || advancing) return;
    advancing = true;
    try {
      const queued = (await all()).filter(doc => doc.status === 'queued').sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
      if (!queued) return;
      const file = await source(queued.id);
      if (!file) {
        await save(transitioned(queued, { status: 'failed', error: 'Upload the original file again.' }, 'Source unavailable'));
        setTimeout(next, 0);
        return;
      }
      active = await save(transitioned(queued, { status: 'processing', progress: 1 }, 'Processing started'));
      if (!worker) {
        worker = new Worker(new URL('./browser-worker.mjs', import.meta.url), { type: 'module' });
        worker.onmessage = receive;
        worker.onerror = workerError;
      }
      worker.postMessage({ id: active.id, name: active.name, file });
    } finally { advancing = false; }
  }
  let messages = Promise.resolve();
  const receive = ({ data }) => {
    messages = messages.then(async () => {
      if (active?.id !== data.id) return;
      if (data.progress !== undefined) {
        if (data.progress - active.progress >= 8) active = await save({ ...active, progress: data.progress });
        return;
      }
      const complete = data.error
        ? transitioned(active, { status: 'failed', progress: 100, error: data.error }, 'Processing failed')
        : transitioned(active, { ...data.result, status: 'validated', progress: 100, error: null }, 'Extraction finished');
      await save(complete);
      active = null;
      await next();
    }).catch(console.error);
  };
  const workerError = () => {
    worker?.terminate();
    worker = null;
    messages = messages.then(async () => {
    if (!active) return;
    await save(transitioned(active, { status: 'failed', error: 'The browser could not start document processing.' }, 'Worker failed'));
    active = null;
    await next();
    }).catch(console.error);
  };
  let ownsQueue = !('locks' in navigator);
  if (ownsQueue) await recover();
  else navigator.locks.request('ledgerlens-queue', async () => {
    ownsQueue = true;
    await recover();
    await new Promise(() => {});
  }).catch(console.error);

  async function recover() {
    for (const record of await all()) {
      // Refresh only unedited, bundled samples saved before line-total parsing was corrected.
      const outdated = record.revision === 2 && !record.validationErrors;
      const incomplete = record.invoices.length === 0 && record.history.at(-1)?.action === 'Refresh sample extraction';
      if (record.demo && record.kind === 'Spreadsheet' && record.status === 'validated' && (outdated || incomplete)) {
        await save(transitioned(record, { status: 'queued', progress: 0, invoices: [] }, 'Refresh sample extraction'));
      } else if (record.status === 'processing') await save(transitioned(record, { status: 'queued', progress: 0 }, 'Resumed after reopening'));
    }
    await next();
  }
  function kick() { if (ownsQueue) return next(); }
  channel.onmessage = ({ data }) => { notify(); if (data) void kick(); };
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
      channel.postMessage('updated');
      await kick();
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
      channel.postMessage('updated');
    },
    async retry(id) {
      const current = (await all()).find(document => document.id === id);
      if (!current || current.status !== 'failed') throw new Error('Only failed documents can be reprocessed.');
      await save(transitioned(current, { status: 'queued', progress: 0, error: null }, 'Reprocessing queued'));
      channel.postMessage('updated');
      await kick();
    },
    async file(id) {
      const file = await source(id);
      if (!file) throw new Error('Source file unavailable.');
      return file;
    },
  };
}
