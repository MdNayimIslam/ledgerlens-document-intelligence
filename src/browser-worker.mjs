import * as pdf from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { createWorker, OEM } from 'tesseract.js';
import { processDocument } from './processing.mjs';

pdf.GlobalWorkerOptions.workerSrc = new URL(pdfWorkerUrl, self.location.origin).href;
const asset = path => new URL('./ocr/' + path, self.location.origin).href;
let engine;
const runtime = {
  pdf,
  canvas: (w, h) => new OffscreenCanvas(w, h),
  image: (bytes, ext) => createImageBitmap(new Blob([bytes], { type: ext === 'png' ? 'image/png' : 'image/jpeg' })),
  ocr: async canvas => {
    engine ??= await createWorker('eng', OEM.LSTM_ONLY, {
      langPath: asset('').replace(/\/$/, ''),
      workerPath: asset('worker.min.js'),
      corePath: asset('').replace(/\/$/, ''),
      workerBlobURL: false,
      cacheMethod: 'none',
    });
    const { data: { text, confidence } } = await engine.recognize(await canvas.convertToBlob());
    return { text, confidence };
  },
};
self.onmessage = async ({ data }) => {
  const { id, name, file } = data;
  try {
    const result = await processDocument(name, new Uint8Array(await file.arrayBuffer()), runtime, progress => self.postMessage({ id, progress }));
    self.postMessage({ id, result });
  } catch (error) {
    self.postMessage({ id, error: error.message || 'Processing failed.' });
  }
};
