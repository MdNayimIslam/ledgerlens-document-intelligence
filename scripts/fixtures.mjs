import { mkdir, writeFile } from 'node:fs/promises';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { createCanvas } from '@napi-rs/canvas';
import * as XLSX from 'xlsx';
import UTIF from 'utif';

const sample = (number, supplier, subtotal, tax, total = subtotal + tax, extra = {}) => ({
  number, date: '2026-10-16', supplier, customer: 'Briar Consulting',
  subtotal, tax, total, currency: 'USD', ...extra,
});
const northstar = sample('INV-1048', 'Northstar Office', 460, 46);
const studio = sample('INV-1049', 'Fieldwork Studio', 240, 24, 250);
const harbour = sample('INV-1051', 'Harbour Logistics', 320, 32, 352, { currency: 'GBP' });
const beryl = sample('INV-1052', 'Beryl Software', 185, 18.5);
const vista = sample('INV-1053', 'Vista Equipment', 210, 21);
const pine = sample('INV-1054', 'Pine Office', 80, 8);
const quay = sample('INV-1055', 'Quay Transport', 110, 11);
const orbit = sample('INV-1056', 'Orbit Supplies', 95, 9.5);
const atlas = sample('INV-1057', 'Atlas Service', 68, 6.8);

function lines(invoice) {
  return [
    ['Invoice Number', invoice.number],
    ['Invoice Date', invoice.date],
    ['Supplier', invoice.supplier],
    ['Customer', invoice.customer],
    ['Currency', invoice.currency],
    ['table', 'Description  |  Quantity  |  Unit Price  |  Amount'],
    ['item', 'Office supplies  |  2  |  ' + (invoice.subtotal / 2).toFixed(2) + '  |  ' + invoice.subtotal.toFixed(2)],
    ['Subtotal', invoice.subtotal.toFixed(2)],
    ['Tax', invoice.tax === null ? null : invoice.tax.toFixed(2)],
    ['Total', invoice.total.toFixed(2)],
  ].filter(([, value]) => value !== null);
}

async function makePdf(invoice, pageCount = 1, batch = false) {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  for (let index = 0; index < pageCount; index += 1) {
    const page = doc.addPage([595, 842]);
    page.drawText(index && !batch ? 'Billing notes and supporting details' : 'INVOICE', { x: 56, y: 755, size: 24, font: bold, color: rgb(.12, .32, .24) });
    const rows = batch ? lines({ ...invoice, number: 'BATCH-' + (index + 1) }) :
      index ? [['Notes', 'Services delivered as agreed.']] : lines(invoice);
    for (const [position, [label, value]] of rows.entries()) {
      const line = ['item', 'table'].includes(label) ? value : label + ': ' + value;
      page.drawText(line, { x: 56, y: 706 - position * 33, size: 15, font: regular });
    }
  }
  return doc.save();
}

function makeImage(invoice, faded = false) {
  const canvas = createCanvas(1070, 780);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = faded ? '#efeee9' : '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = faded ? '#716b60' : '#111a16';
  ctx.font = 'bold 44px Arial';
  ctx.fillText('INVOICE', 64, 86);
  ctx.font = '29px Arial';
  lines(invoice).forEach(([label, value], i) => ctx.fillText(['item', 'table'].includes(label) ? value : label + ': ' + value, 64, 155 + i * 48));
  return canvas;
}

function sheet(invoices) {
  return XLSX.utils.aoa_to_sheet([
    ['Invoice Number', 'Invoice Date', 'Supplier', 'Customer', 'Subtotal', 'Tax', 'Total', 'Currency', 'Description', 'Quantity', 'Unit Price', 'Line Total'],
    ...invoices.map(invoice => [invoice.number, invoice.date, invoice.supplier, invoice.customer, invoice.subtotal, invoice.tax, invoice.total, invoice.currency, 'Office supplies', 2, invoice.subtotal / 2, invoice.subtotal]),
  ]);
}

function workbook(sheets, type) {
  const wb = XLSX.utils.book_new();
  for (const [name, entries] of sheets) XLSX.utils.book_append_sheet(wb, sheet(entries), name);
  return XLSX.write(wb, { type: 'buffer', bookType: type });
}

async function scanPdf(canvas) {
  const doc = await PDFDocument.create();
  const image = await doc.embedPng(canvas.toBuffer('image/png'));
  const page = doc.addPage([650, 475]);
  page.drawImage(image, { x: 0, y: 0, width: 650, height: 475 });
  return doc.save();
}

// Different layout family, with separate columns, page headers and distracting dates.
async function twoColumnReceipt(){
  const pdf=await PDFDocument.create();
  const page=pdf.addPage([612,792]);
  const font=await pdf.embedFont(StandardFonts.Helvetica);
  const rows=[
    ['PURCHASE RECORD','COPY'],
    ['Bill No: RX-061','Date of issue: 8 June 2026'],
    ['Merchant name: Pine & Co','Bill to: Oak Studio'],
    ['Due date: 2026-07-08','Currency: GBP'],
    ['Description    Qty    Rate    Amount'],
    ['Print service    4    7.50    30.00'],
    ['Paper    2    5.00    10.00'],
    ['Net amount: 40.00'],
    ['VAT (20%): 8.00'],
    ['Gross total: 48.00']
  ];
  rows.forEach((cols,r)=>cols.forEach((cell,c)=>page.drawText(cell,{font,x:45+275*c,y:720-r*40,size:13})));
  return pdf.save();
}

export async function cases() {
  const tiff = makeImage(atlas);
  const image = tiff.getContext('2d').getImageData(0, 0, tiff.width, tiff.height);
  const missing = { ...pine, tax: null };
  const dataset = [
    { name: 'northstar-INV-1048.pdf', expected: [northstar], demo: true, bytes: await makePdf(northstar) },
    { name: 'studio-INV-1049.pdf', expected: [studio], demo: true, bytes: await makePdf(studio) },
    { name: 'october-register.xlsx', expected: [northstar, { ...studio, total: 264 }], demo: true, bytes: workbook([['Reconciled', [northstar]], ['Ledger', [{ ...studio, total: 264 }]]], 'xlsx') },
    { name: 'harbour-INV-1051.pdf', expected: [harbour], demo: true, bytes: await makePdf(harbour, 2) },
    { name: 'beryl-INV-1052.csv', expected: [beryl], demo: true, bytes: workbook([['Beryl', [beryl]]], 'csv') },
    { name: 'northstar-copy.pdf', expected: [northstar], bytes: await makePdf(northstar) },
    { name: 'vista-faded-scan.png', expected: [vista], bytes: makeImage(vista, true).toBuffer('image/png') },
    { name: 'pine-photo.jpg', expected: [missing], bytes: makeImage(missing).toBuffer('image/jpeg') },
    { name: 'quay-scanned.pdf', expected: [quay], bytes: await scanPdf(makeImage(quay)) },
    { name: 'orbit-legacy.xls', expected: [orbit], bytes: workbook([['Archive', [orbit]]], 'biff8') },
    { name: 'atlas-scan.tiff', expected: [atlas], bytes: new Uint8Array(UTIF.encodeImage(image.data.buffer, tiff.width, tiff.height)) },
    {
      name: 'alternate-register.csv',
      expected: [{ number: 'RC-17', date: '2026-11-08', supplier: 'Paper Co', customer: 'West', currency: 'EUR', subtotal: 35, tax: 0, total: 35,
        items: [{ description: 'Paper', quantity: 2, unitPrice: 15, amount: 30 }, { description: 'Pens', quantity: 1, unitPrice: 5, amount: 5 }] }],
      bytes: Buffer.from(['Receipt No,Issue Date,Vendor,Buyer,Currency Code,Net Amount,VAT,Amount Due,Product,Qty,Rate,Line Amount',
        'RC-17,November 8 2026,Paper Co,West,EUR,35,0,35,Paper,2,15,30',
        'RC-17,November 8 2026,Paper Co,West,EUR,35,0,35,Pens,1,5,5'].join('\n')),
    },
    { name:'two-column-receipt.pdf', bytes:await twoColumnReceipt(), expected:[{
      number:'RX-061',date:'2026-06-08',supplier:'Pine & Co',customer:'Oak Studio',currency:'GBP',subtotal:40,tax:8,total:48,
      items:[{description:'Print service',quantity:4,unitPrice:7.5,amount:30},{description:'Paper',quantity:2,unitPrice:5,amount:10}]
    }]},
    { name: 'damaged.pdf', expected: null, bytes: Buffer.from('not a PDF') },
  ];
  for (const item of dataset) for (const truth of item.expected ?? []) {
    truth.items ??= [{ description: 'Office supplies', quantity: 2, unitPrice: truth.subtotal / 2, amount: truth.subtotal }];
  }
  return dataset;
}

export async function writeSamples() {
  await mkdir('public/samples', { recursive: true });
  for (const item of await cases()) if (item.demo || ['vista-faded-scan.png','quay-scanned.pdf'].includes(item.name)) await writeFile('public/samples/' + item.name, item.bytes);
}

export async function largeDigitalPdf(pageCount = 1000) {
  return makePdf(northstar, pageCount, true);
}
