import { copyFile, mkdir } from 'node:fs/promises';

const copies = {
  'tesseract.js/dist/worker.min.js': 'worker.min.js',
  'tesseract.js-core/tesseract-core-lstm.wasm.js': 'tesseract-core-lstm.wasm.js',
  'tesseract.js-core/tesseract-core-lstm.wasm': 'tesseract-core-lstm.wasm',
  'tesseract.js-core/tesseract-core-simd-lstm.wasm.js': 'tesseract-core-simd-lstm.wasm.js',
  'tesseract.js-core/tesseract-core-simd-lstm.wasm': 'tesseract-core-simd-lstm.wasm',
  '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz': 'eng.traineddata.gz',
};
await mkdir('public/ocr', { recursive: true });
await Promise.all(Object.entries(copies).map(([source, name]) => copyFile('node_modules/' + source, 'public/ocr/' + name)));
