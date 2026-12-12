export const MAX_BYTES = 40 * 1024 * 1024;
export const MAX_BATCH = 12;
const extensions = { pdf: 'PDF', jpg: 'Image', jpeg: 'Image', png: 'Image', tif: 'Image', tiff: 'Image', xlsx: 'Spreadsheet', xls: 'Spreadsheet', csv: 'Spreadsheet' };
export const extension = name => name.split('.').pop().toLowerCase();

export function checkUpload(name, size) {
  const kind = extensions[extension(name)];
  if (typeof kind !== 'string') throw new Error('Choose PDF, JPG, PNG, TIFF, XLSX, XLS, or CSV.');
  if (size < 1) throw new Error('This file is empty.');
  if (size > MAX_BYTES) throw new Error('This file exceeds the 40 MB document limit.');
  return kind;
}
