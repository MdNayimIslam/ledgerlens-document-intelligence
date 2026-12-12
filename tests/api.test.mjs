import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createWorkspace } from '../server/index.mjs';

async function until(fetchValue, predicate) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const value = await fetchValue();
    if (predicate(value)) return value;
    await new Promise(resolve => setTimeout(resolve, 45));
  }
  throw new Error('Timed out waiting for document processing');
}

test('REST uploads a batch, extracts, filters, corrects, and reprocesses a failed file', async t => {
  const workspace = createWorkspace({ database: ':memory:' });
  const server = workspace.app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.on('listening', resolve));
  t.after(async () => { await workspace.close(); await new Promise(resolve => server.close(resolve)); });
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  const body = new FormData();
  const csv = await readFile(new URL('../public/samples/beryl-INV-1052.csv', import.meta.url));
  body.append('documents', new Blob([csv]), 'beryl.csv');
  body.append('documents', new Blob(['broken']), 'broken.pdf');
  const response = await fetch(base + '/documents', { method: 'POST', body });
  assert.equal(response.status, 202);
  const [good, bad] = await response.json();
  const get = async id => (await fetch(base + '/documents/' + id)).json();
  const document = await until(() => get(good.id), result => result.status === 'validated');
  assert.equal(document.invoices[0].total, 203.5);
  assert.equal((await (await fetch(base + '/documents?q=Beryl')).json()).length, 1);
  const corrected = await fetch(base + '/documents/' + good.id + '/invoices/0', {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ changes: { total: '200' }, revision: document.revision }),
  });
  assert.equal(corrected.status, 200);
  assert.equal((await corrected.json()).status, 'review');
  const stale = await fetch(base + '/documents/' + good.id + '/invoices/0', {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ changes: { total: '203.50' }, revision: document.revision }),
  });
  assert.equal(stale.status, 409);
  const fail = await until(() => get(bad.id), result => result.status === 'failed');
  assert.match(fail.error, /file contents/);
  const retry = await fetch(base + '/documents/' + bad.id + '/retry', { method: 'POST' });
  assert.equal(retry.status, 202);
  await until(() => get(bad.id), result => result.status === 'failed' && result.history.some(entry => entry.action === 'Reprocessing queued'));
  const source = await fetch(base + '/documents/' + good.id + '/source');
  assert.match(source.headers.get('content-disposition'), /attachment/);
  assert.deepEqual(Buffer.from(await source.arrayBuffer()), csv);
  const forbidden = await fetch(base + '/documents', { headers: { Origin: 'https://remote.example' } });
  assert.equal(forbidden.status, 403);
});
