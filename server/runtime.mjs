import { createCanvas, loadImage, DOMMatrix, Path2D, ImageData } from '@napi-rs/canvas';
import { createWorker as createOCR, OEM } from 'tesseract.js';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

for (const [name, value] of Object.entries({ DOMMatrix, Path2D, ImageData })) globalThis[name] ??= value;
const pdf = await import('pdfjs-dist/legacy/build/pdf.mjs');
const assets = fileURLToPath(new URL('../node_modules/pdfjs-dist/standard_fonts/', import.meta.url));
const langPath = fileURLToPath(new URL('../node_modules/@tesseract.js-data/eng/4.0.0_best_int/', import.meta.url));
const pdfRuntime = { OPS: pdf.OPS, getDocument: config => pdf.getDocument({ ...config, standardFontDataUrl: assets }) };
let engine;
export const runtime = {
  pdf: pdfRuntime,
  canvas: createCanvas,
  image: bytes => loadImage(Buffer.from(bytes)),
  pdfRasterizer: async bytes => {
    const directory = await mkdtemp(join(tmpdir(), 'ledgerlens-'));
    const file = join(directory, 'document.pdf');
    const close = () => rm(directory, { recursive: true, force: true });
    let env = process.env;
    try {
      await writeFile(file, bytes, { mode: 0o600 });
      // Standalone macOS Poppler can lack a fontconfig file. Scope the
      // fallback to the renderer and remove it with the job directory.
      if (process.platform === 'darwin' && !env.FONTCONFIG_FILE && !env.FONTCONFIG_PATH &&
          !['/etc','/usr/local/etc','/opt/homebrew/etc','/opt/local/etc'].some(root => existsSync(root + '/fonts/fonts.conf'))) {
        const config = join(directory, 'fonts.conf');
        const cache = directory.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
        await writeFile(config, '<fontconfig><dir>/System/Library/Fonts</dir><cachedir>' + cache + '</cachedir></fontconfig>', {mode:0o600});
        env = {...env, FONTCONFIG_FILE:config};
      }
    }
    catch (error) { await close(); throw error; }
    return {
      async page(index) {
        let stdout;
        try {
          ({ stdout } = await promisify(execFile)('pdftoppm', ['-png', '-r', '180', '-scale-to', '2550', '-f', String(index), '-l', String(index), '-singlefile', file], { env, encoding: 'buffer', maxBuffer: 25 * 1024 * 1024, timeout: 45000 }));
        } catch (error) {
          if (error.code === 'ENOENT') throw new Error('Install Poppler (pdftoppm) to OCR scanned PDFs in the local REST workspace.');
          throw new Error('Could not render PDF page ' + index + ' for OCR.');
        }
        const image = await loadImage(stdout);
        const canvas = createCanvas(image.width, image.height);
        canvas.getContext('2d').drawImage(image, 0, 0);
        return canvas;
      },
      close,
    };
  },
  ocr: async canvas => {
    engine ??= await createOCR('eng', OEM.LSTM_ONLY, { langPath, cacheMethod: 'none' });
    const { data: { text, confidence } } = await engine.recognize(canvas.toBuffer('image/png'));
    return { text, confidence };
  },
};
export async function closeOCR() {
  await engine?.terminate();
  engine = undefined;
}
