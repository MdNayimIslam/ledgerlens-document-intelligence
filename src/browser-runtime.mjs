import * as pdf from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { createWorker, OEM } from 'tesseract.js';
import { processDocument } from './processing.mjs';

pdf.GlobalWorkerOptions.workerSrc = new URL(pdfWorkerUrl, self.location.origin).href;
const asset = path => new URL('/ocr/' + path, self.location.origin).href;
let engine;

async function startOCR() {
  // Tesseract can report a model-load failure only through its callback.
  let timer;
  let expired = false;
  const ready = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error('OCR model timed out. Check your connection and retry.')), 60000);
    const loading = createWorker('eng', OEM.LSTM_ONLY, {
      langPath: asset('').replace(/\/$/, ''),
      workerPath: asset('worker.min.js'),
      corePath: asset('').replace(/\/$/, ''),
      workerBlobURL: false,
      cacheMethod: 'none',
      errorHandler: reason => reject(new Error(String(reason))),
    });
    loading.then(worker => {
      if (expired) void worker.terminate();
      else resolve(worker);
    }, reject);
  });
  try { return await ready; }
  catch (err) {
    expired = true;
    throw new Error('OCR could not initialise. ' + String(err?.message || err || 'Check the connection and retry.').slice(0, 200));
  } finally { clearTimeout(timer); }
}
const runtime = {
  pdf,
  canvas: (w, h) => new OffscreenCanvas(w, h),
  image: (bytes, ext) => createImageBitmap(new Blob([bytes], { type: ext === 'png' ? 'image/png' : 'image/jpeg' })),
  ocr: async canvas => {
    engine ??= await startOCR();
    const { data: { text, confidence } } = await engine.recognize(await canvas.convertToBlob());
    return { text, confidence };
  },
};
export async function extractFile({name, file}, progress) {
  return processDocument(name, new Uint8Array(await file.arrayBuffer()), runtime, progress);
}
