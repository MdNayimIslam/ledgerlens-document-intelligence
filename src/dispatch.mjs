// One document at a time. Reuse a warm worker until it becomes unavailable.
// A worker crash retries the same File locally, never via a remote upload.
export function createDispatcher(spawn, fallback, deliver) {
  let worker;
  let current;
  let direct = false;
  function receive(data) {
    if (!current || data.id !== current.id) return;
    if (data.progress === undefined) current = null;
    deliver({ data });
  }
  async function runDirect(job) {
    try {
      const result = await fallback(job, progress => receive({ id: job.id, progress }));
      receive({ id: job.id, result });
    } catch (error) {
      receive({ id: job.id, error: String(error?.message || error || 'Processing failed. Please retry.') });
    }
  }
  function failover(event) {
    event?.preventDefault?.();
    console.warn('Switching to in-page processing.', event?.message || 'Document worker unavailable.');
    worker?.terminate();
    worker = null;
    direct = true;
    if (current) void runDirect(current);
  }
  return job => {
    if (current) throw new Error('Document processor is busy.');
    current = job;
    if (direct) return void runDirect(job);
    try {
      if (!worker) {
        const instance = spawn();
        worker = instance;
        instance.onmessage = ({ data }) => { if (instance === worker) receive(data); };
        instance.onerror = instance.onmessageerror = event => { if (instance === worker) failover(event); };
      }
      worker.postMessage(job);
    } catch (error) { failover(error); }
  };
}

// Hold the cross-tab lock during a drain only. A tab left open overnight
// should not keep running yesterday's worker for tomorrow's uploads.
export function scheduleQueue(locks, drain, onError = console.error) {
  let pending = Promise.resolve();
  return () => {
    pending = pending.then(() => locks
      ? locks.request('ledgerlens-queue', drain)
      : drain()).catch(onError);
    return pending;
  };
}
