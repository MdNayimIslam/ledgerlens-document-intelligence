import test from 'node:test';
import assert from 'node:assert/strict';
import { createDispatcher } from '../src/dispatch.mjs';

const first = { id: 'a', file: new Blob(['sample']) };
const second = { id: 'b', file: new Blob(['next']) };
const flush = () => new Promise(resolve => setImmediate(resolve));

test('worker crash retries the original locally once, ignores stale signals and continues the queue', async () => {
  const events = [];
  let stops = 0;
  const worker = { postMessage() {}, terminate(){ stops++; } };
  const send = createDispatcher(() => worker, async ({file}, progress) => {
    progress(10);
    return file.text();
  }, ({data}) => events.push(data));
  send(first);
  worker.onerror({});
  worker.onerror({});
  worker.onmessage({data:{ id:'a', result:'stale' }});
  await flush();
  send(second);
  await flush();
  assert.equal(stops,1);
  assert.deepEqual(events, [{id:'a', progress:10},{id:'a', result:'sample'}, {id:'b',progress:10},{id:'b', result:'next'}]);
});

test('startup and fallback failures produce a terminal result and release the busy state', async () => {
  const events = [];
  const send = createDispatcher(() => {throw new Error('Unavailable');}, async () => { throw new Error('Model offline'); }, ({data}) => events.push(data));
  send(first);
  assert.throws(()=>send(second),/busy/);
  await flush();
  send(second);
  await flush();
  assert.deepEqual(events,[{id:'a',error:'Model offline'},{id:'b',error:'Model offline'}]);
});

test('document rejection is not a crash and does not repeat malformed inputs', () => {
  const events = [];
  const worker = { postMessage({id}) { this.onmessage({data:{id,error:'Invalid PDF'}}); } };
  const send = createDispatcher(() => worker, () => assert.fail(), ({data}) => events.push(data));
  send(first);
  send(second);
  assert.deepEqual(events,[{id:'a',error:'Invalid PDF'},{id:'b',error:'Invalid PDF'}]);
});
