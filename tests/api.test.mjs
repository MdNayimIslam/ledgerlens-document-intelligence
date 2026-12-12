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

test('REST reconciles a PDF and two-sheet ledger, then persists a correction across restarts', async t => {
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const directory = await mkdtemp(join(tmpdir(), 'ledgerlens-test-'));
  let workspace, server, base;
  async function start() {
    workspace = createWorkspace({ database: join(directory, 'test.sqlite') });
    server = workspace.app.listen(0,'127.0.0.1');
    await new Promise(resolve => server.on('listening', resolve));
    base = 'http://127.0.0.1:' + server.address().port + '/api';
  }
  async function stop() {
    await new Promise(resolve => server.close(resolve));
    await workspace.close();
  }
  await start();
  t.after(async () => { await stop(); await rm(directory,{recursive:true,force:true}); });
  const batch = new FormData();
  for (const name of ['studio-INV-1049.pdf','october-register.xlsx']) {
    batch.append('documents',new Blob([await readFile(new URL('../public/samples/'+name,import.meta.url))]),name);
  }
  const [pdf] = await (await fetch(base+'/documents',{method:'POST',body:batch})).json();
  const list = async () => (await fetch(base+'/documents?status=review')).json();
  const reviews = await until(list, docs => docs.length === 2);
  const record = reviews.find(doc=>doc.id===pdf.id);
  assert.equal(record.matches[0].type,'Conflict');
  assert.ok(record.validationErrors.length > 0);
  const response = await fetch(base+'/documents/'+pdf.id+'/invoices/0',{
    method:'PATCH',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({changes:{total:264},revision:record.revision})
  });
  assert.equal((await response.json()).status,'validated');
  await stop();
  await start();
  assert.deepEqual(await list(),[]);
  const updated = await (await fetch(base+'/documents/'+pdf.id)).json();
  assert.equal(updated.invoices[0].total,264);
  assert.equal(updated.matches[0].type,'Cross-checked');
  assert.equal(updated.validationErrors.length,0);
  assert.match(updated.history.at(-1).action,/Corrected total/);
  const empty = await fetch(base+'/documents',{method:'POST'});
  assert.equal(empty.status,400);
});

test('API progress, invalid filters, host checks and unsupported edits', async t => {
  const workspace = createWorkspace({database:':memory:'});
  const server = workspace.app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.on('listening',resolve));
  t.after(async()=>{ await new Promise(resolve=>server.close(resolve)); await workspace.close(); });
  const base = 'http://127.0.0.1:'+server.address().port+'/api';
  assert.deepEqual(await (await fetch(base+'/progress')).json(),[]);
  assert.equal((await fetch(base+'/documents?mode=fuzzy')).status,400);
  assert.equal((await fetch(base+'/documents?status=unknown')).status,400);
  const {get}=await import('node:http');
  const code=await new Promise((resolve,reject)=>get(base+'/documents',{headers:{Host:'untrusted.example'}},r=>{r.resume();resolve(r.statusCode);}).on('error',reject));
  assert.equal(code,403);
  const body=new FormData();
  body.append('documents',new Blob(['Invoice No,Supplier,Total\nX-02,ABC,570']),'a.csv');
  const [item]=await (await fetch(base+'/documents',{method:'POST',body})).json();
  const result=await until(async()=> (await fetch(base+'/documents/'+item.id)).json(),d=>d.status==='review');
  const patch=await fetch(base+'/documents/'+item.id+'/invoices/0',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:result.revision,changes:{total:[]}})});
  assert.equal(patch.status,400);
});

test('REST resolves the mixed-scan, exact-lookup, service table and duplicate-row regressions together', {timeout:90000}, async t => {
  const workspace = createWorkspace({database:':memory:'});
  const server = workspace.app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.on('listening', resolve));
  t.after(async()=>{await workspace.close(); await new Promise(resolve=>server.close(resolve));});
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  const get = async path => {
    const response = await fetch(base + path);
    assert.equal(response.status,200);
    return response.json();
  };
  const batch = new FormData();
  for (const name of ['short.pdf','long.pdf','same-number-different-value.pdf','repeat.csv','service.pdf','scan-with-stamp.pdf']) {
    const bytes=await readFile(new URL('./fixtures/'+name,import.meta.url));
    batch.append('documents',new Blob([bytes]),name);
  }
  const accepted=await fetch(base+'/documents',{method:'POST',body:batch});
  assert.equal(accepted.status,202);
  const submitted=await accepted.json();
  assert.equal(submitted.length,6);
  for(let n=0; n<700 && (await get('/progress')).length; n++) await new Promise(resolve=>setTimeout(resolve,100));
  assert.equal((await get('/progress')).length,0);
  for(const mode of ['keyword','semantic']){
    const hits=await get('/documents?q=NX-10&mode='+mode);
    assert.deepEqual(hits.map(d=>d.name).sort(),['same-number-different-value.pdf','short.pdf']);
    assert.ok(hits.every(d=>d.matches.some(m=>m.type==='Conflict')));
  }
  const repeat=await get('/documents/'+submitted[3].id);
  assert.ok(repeat.issues.some(i=>i.type==='duplicate' && i.message.includes('rows 2 and 3')));
  const change=await fetch(base+'/documents/'+repeat.id+'/invoices/0',{
    method:'PATCH',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({revision:repeat.revision,changes:{items:repeat.invoices[0].items.slice(0,1),confirmUncertain:true}})
  });
  assert.equal(change.status,200);
  assert.equal((await change.json()).status,'validated');
  const service=await get('/documents/'+submitted[4].id);
  assert.equal(service.invoices[0].items[0].amount,1200);
  const mixed=await get('/documents/'+submitted[5].id);
  assert.equal(mixed.ocrPages,1);
  assert.equal(mixed.invoices[0].number,'INV-1053');
  assert.equal(mixed.invoices[0].total,231);
});
