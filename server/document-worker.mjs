import { parentPort } from 'node:worker_threads';
import { runtime } from './runtime.mjs';
import { processDocument } from '../src/processing.mjs';

parentPort.on('message', async ({ id, name, bytes }) => {
  try {
    const result = await processDocument(name, bytes, runtime, progress => parentPort.postMessage({ id, progress }));
    parentPort.postMessage({ id, result });
  } catch (error) {
    parentPort.postMessage({ id, error: error.message || 'Processing failed.' });
  }
});
