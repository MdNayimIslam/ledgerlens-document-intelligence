import XLSX from 'xlsx';
import UTIF from 'utif';
import { emptyInvoice, fromSheet, fromText, invoiceKey } from './invoice.mjs';

import { checkUpload, extension } from './upload.mjs';
export { checkUpload, MAX_BYTES, MAX_BATCH } from './upload.mjs';

const MAX_PIXELS = 16_000_000;
const MAX_TEXT = 2_000_000;
const MAX_PAGES = 1200;
const MAX_ROWS = 5000;
const magic = (bytes, signature) => signature.every((value, index) => bytes[index] === value);

function checkSignature(ext, bytes) {
  if (ext === 'csv') {
    if (bytes.includes(0)) throw new Error('Only text CSV files are supported.');
    return;
  }
  const matches = {
    pdf: () => new TextDecoder().decode(bytes.slice(0, 1024)).includes('%PDF-'),
    jpg: () => magic(bytes, [255, 216, 255]),
    jpeg: () => magic(bytes, [255, 216, 255]),
    png: () => magic(bytes, [137, 80, 78, 71, 13, 10, 26, 10]),
    tif: () => magic(bytes, [73, 73, 42, 0]) || magic(bytes, [77, 77, 0, 42]),
    tiff: () => magic(bytes, [73, 73, 42, 0]) || magic(bytes, [77, 77, 0, 42]),
    xlsx: () => magic(bytes, [80, 75, 3, 4]),
    xls: () => magic(bytes, [208, 207, 17, 224, 161, 177, 26, 225]),
  };
  if (!matches[ext]()) throw new Error('The file contents do not match the file type. The file may be corrupt.');
}

function checkWorkbookZip(bytes) {
  const zip = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const floor = Math.max(0, bytes.length - 65557);
  let end = bytes.length - 22;
  while (end >= floor && zip.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < floor) throw new Error('This spreadsheet archive is incomplete.');
  const entries = zip.getUint16(end + 10, true);
  let offset = zip.getUint32(end + 16, true);
  let expanded = 0;
  if (entries > 2000) throw new Error('The workbook contains too many entries.');
  for (let entry = 0; entry < entries; entry += 1) {
    if (offset + 46 > end || zip.getUint32(offset, true) !== 0x02014b50) throw new Error('This spreadsheet archive is corrupt.');
    expanded += zip.getUint32(offset + 24, true);
    if (expanded > 100_000_000) throw new Error('The uncompressed workbook exceeds the processing limit.');
    offset += 46 + zip.getUint16(offset + 28, true) + zip.getUint16(offset + 30, true) + zip.getUint16(offset + 32, true);
  }
}

function pdfLines(items) {
  const lines = new Map();
  for (const item of items) {
    if (!item.str?.trim()) continue;
    const y = Math.round(item.transform[5] / 3) * 3;
    if (!lines.has(y)) lines.set(y, []);
    lines.get(y).push(item);
  }
  return [...lines.entries()].sort((a, b) => b[0] - a[0]).map(([, parts]) => {
    parts.sort((a, b) => a.transform[4] - b.transform[4]);
    let result = '';
    let edge;
    for (const part of parts) {
      if (edge !== undefined) result += part.transform[4] - edge > 12 ? '  ' : ' ';
      result += part.str.trim();
      edge = part.transform[4] + part.width;
    }
    return result;
  }).join('\n');
}

// Digital headers and stamps can coexist with a scan. Check for a substantial
// raster only when the native text lacks invoice structure. Avoid decoding
// images or invoking OCR on complete digital invoices.
async function needsOCR(page, text, ops) {
  if (text.replace(/\W/g, '').length < 20) return true;
  if (!ops || (/\b(?:subtotal|sub[- ]total|net amount)\b/i.test(text) &&
    /\b(?:quantity|qty|units)\b/i.test(text) && /\b(?:total|amount due)\b/i.test(text))) return false;
  const { fnArray, argsArray } = await page.getOperatorList();
  return fnArray.some((fn, i) => {
    const args = argsArray[i];
    if (fn === ops.paintImageXObject) return args[1] * args[2] >= 90000;
    if (fn === ops.paintInlineImageXObject) return args[0].width * args[0].height >= 90000;
    return false;
  });
}

function mergePageText(native, recognized) {
  if (!native.trim()) return recognized;
  const key = line => line.toLowerCase().replace(/\s+/g, ' ').trim();
  const known = new Set(native.split('\n').map(key));
  const extra = recognized.split('\n').filter(line => !known.has(key(line)));
  return [native, ...extra].join('\n');
}

export function buildInvoiceGroups(texts, confidence = []) {
  const groups = [];
  let start = 0;
  let active;
  function emit(end) {
    const result = fromText(texts.slice(start,end).join('\n'));
    result.source = { firstPage:start+1, lastPage:end };
    const scores = confidence.slice(start,end).filter(Number.isFinite);
    if (scores.length) result.ocrConfidence = Math.min(...scores);
    groups.push(result);
    start=end;
  }
  for (const [index, text] of texts.entries()) {
    const next = fromText(text);
    const key = invoiceKey(next);
    if (key && active && (invoiceKey(active) !== key ||
        (next.supplier && active.supplier && next.supplier !== active.supplier) ||
        (next.total !== null && active.total !== null && next.items.length && active.items.length))) {
      emit(index);
    }
    if (key) active = next;
  }
  if (texts.length) emit(texts.length);
  return groups.length ? groups : [emptyInvoice()];
}

function safePixels(width, height) {
  if (!width || !height || width * height > MAX_PIXELS) throw new Error('Image exceeds the 16-megapixel OCR limit. Resize it and upload again.');
}

export async function processDocument(name, bytes, runtime, onProgress = () => {}) {
  const kind = checkUpload(name, bytes.length);
  const ext = extension(name);
  checkSignature(ext, bytes);
  const started = performance.now();
  const confidence = [];
  const recognize = async (canvas, index) => {
    const result = await runtime.ocr(canvas);
    if (typeof result === 'string') return result;
    confidence[index] = result.confidence;
    return result.text;
  };
  let units = 1;
  let ocrPages = 0;
  let text = '';
  let invoices;
  onProgress(5);
  if (kind === 'Spreadsheet') {
    if (ext === 'xlsx') checkWorkbookZip(bytes);
    const source = ext === 'csv' ? new TextDecoder('utf-8', { fatal: true }).decode(bytes) : bytes;
    const workbook = XLSX.read(source, { type: ext === 'csv' ? 'string' : 'array', cellDates: true, cellText: false, raw: ext === 'csv', sheetRows: MAX_ROWS + 1 });
    if (workbook.SheetNames.length > 75) throw new Error('The workbook has more than 75 sheets.');
    units = workbook.SheetNames.length;
    invoices = [];
    for (const [index, sheetName] of workbook.SheetNames.entries()) {
      const sheet = workbook.Sheets[sheetName];
      const bounds = sheet['!fullref'] ?? sheet['!ref'];
      if (bounds) {
        const range = XLSX.utils.decode_range(bounds);
        if (range.e.r - range.s.r + 1 > MAX_ROWS || range.e.c - range.s.c + 1 > 100) throw new Error('A sheet exceeds 5,000 rows or 100 columns.');
      }
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, UTC: true, blankrows: true, defval: '' }).map(row =>
        row.map(cell => cell instanceof Date ? cell.toISOString().slice(0, 10) : cell));
      const startRow = sheet['!ref'] ? XLSX.utils.decode_range(sheet['!ref']).s.r : 0;
      const extracted = fromSheet(rows, sheetName, startRow);
      if (invoices.length + extracted.length > 10000) throw new Error('Split this workbook into batches of at most 10,000 invoices.');
      invoices.push(...extracted);
      if (text.length >= MAX_TEXT) throw new Error('Split the workbook into smaller files. Too much text to index.');
      text += (sheetName + '\n' + rows.map(row => row.join(' | ')).join('\n') + '\n\n');
      if (text.length > MAX_TEXT) throw new Error('Split the workbook into smaller files. Too much text to index.');
      onProgress(10 + Math.round((index + 1) * 84 / Math.max(units, 1)));
    }
    if (!invoices.length) invoices = [emptyInvoice()];
  } else if (kind === 'PDF') {
    let rasterizer;
    const task = runtime.pdf.getDocument({ data: runtime.pdfRasterizer ? bytes.slice() : bytes, isEvalSupported: false, useSystemFonts: true, enableXfa: false });
    try {
      const doc = await task.promise;
      units = doc.numPages;
      if (units > MAX_PAGES) throw new Error('The PDF exceeds the 1,200-page processing limit.');
      const texts = [];
      let counted = 0;
      for (let index = 1; index <= units; index += 1) {
        const page = await doc.getPage(index);
        try {
          let body = pdfLines((await page.getTextContent()).items);
          if (await needsOCR(page, body, runtime.pdf.OPS)) {
            if (runtime.pdfRasterizer) {
              rasterizer ??= await runtime.pdfRasterizer(bytes);
              const canvas = await rasterizer.page(index);
              try { body = mergePageText(body, await recognize(canvas, index-1)); }
              finally { canvas.width = 1; canvas.height = 1; }
            } else {
              const view = page.getViewport({ scale: 1 });
              const scale = Math.min(2.25, 2550 / Math.max(view.width, view.height));
              const viewport = page.getViewport({ scale });
              const canvas = runtime.canvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
              try {
                await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
                body = mergePageText(body, await recognize(canvas, index-1));
              } finally { canvas.width = 1; canvas.height = 1; }
            }
            ocrPages += 1;
          }
          counted += body.length;
          if (counted > MAX_TEXT) throw new Error('The extracted PDF text exceeds the workspace processing limit.');
          texts.push(body);
        } finally { page.cleanup(); }
        onProgress(10 + Math.round(index * 84 / units));
      }
      text = texts.map((body, index) => 'Page ' + (index + 1) + '\n' + body).join('\n\n');
      invoices = buildInvoiceGroups(texts, confidence);
    } finally {
      await Promise.all([task.destroy(), rasterizer?.close()]);
    }
  } else {
    const texts = [];
    if (ext === 'tif' || ext === 'tiff') {
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const pages = UTIF.decode(buffer);
      if (!pages.length || pages.length > 60) throw new Error('The TIFF is empty or exceeds the 60-image limit.');
      units = pages.length;
      for (const [index, page] of pages.entries()) {
        safePixels(page.t256?.[0], page.t257?.[0]);
        UTIF.decodeImage(buffer, page);
        const canvas = runtime.canvas(page.width, page.height);
        const context = canvas.getContext('2d');
        const pixels = context.createImageData(page.width, page.height);
        pixels.data.set(UTIF.toRGBA8(page));
        context.putImageData(pixels, 0, 0);
        try { texts.push(await recognize(canvas, texts.length)); }
        finally { canvas.width = 1; canvas.height = 1; }
        ocrPages += 1;
        onProgress(10 + Math.round((index + 1) * 84 / units));
      }
    } else {
      if (ext === 'png' && bytes.length >= 24) {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        safePixels(view.getUint32(16), view.getUint32(20));
      }
      const image = await runtime.image(bytes, ext);
      try {
        safePixels(image.width, image.height);
        const scale = Math.min(1.75, 2800 / Math.max(image.width, image.height));
        const canvas = runtime.canvas(Math.ceil(image.width * scale), Math.ceil(image.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        try { texts.push(await recognize(canvas, texts.length)); }
        finally { canvas.width = 1; canvas.height = 1; }
      } finally { image.close?.(); }
      ocrPages = 1;
    }
    text = texts.join('\n\n');
    invoices = buildInvoiceGroups(texts, confidence);
  }
  onProgress(100);
  return { kind, text: text.slice(0, MAX_TEXT), invoices, units, ocrPages, processingMs: Math.round(performance.now()-started) };
}
