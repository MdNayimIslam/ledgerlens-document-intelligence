// Disposable synthetic desktop review exercise. This is separate from the scored evaluation set.
import {PDFDocument} from 'pdf-lib';
import {writeFile} from 'node:fs/promises';

const pdf=await PDFDocument.create();
pdf.setTitle('LedgerLens synthetic invoice review');
pdf.setAuthor('LedgerLens');
pdf.setCreationDate(new Date('2026-12-12T00:00:00Z'));
pdf.setModificationDate(new Date('2026-12-12T00:00:00Z'));
for(let i=1;i<=1000;i++){
  const page=pdf.addPage([595,842]);
  const text=[
    'INVOICE','Invoice Number: LL-'+i,'Invoice Date: 2026-12-12',
    'Supplier: Test Studio','Customer: Demo Client','Currency: USD',
    'Description | Quantity | Unit Price | Amount','Book | 1 | 10.00 | 10.00',
    'Subtotal: 10.00','Tax: 1.00','Total: '+([87,998].includes(i)?'12.00':'11.00')
  ].join('\n');
  page.drawText(text,{x:40,y:780,size:14,lineHeight:23});
}
await writeFile(new URL('../public/samples/LL-1000-test.pdf',import.meta.url),await pdf.save());
