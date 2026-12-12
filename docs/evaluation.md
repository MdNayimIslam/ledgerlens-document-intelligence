# Evaluation

Run `npm run evaluate` from the repository root. The fixture generator defines the expected invoice fields separately from the extractor and produces fictional PDFs, images and spreadsheets. The detailed per-document results, measured timings, and runtime platform are recorded in [evaluation.json](evaluation.json).

The evaluation compares exact values for invoice number, date, supplier, customer, subtotal, tax, total and currency. One sample intentionally omits a tax field and expects a null. The evaluation also exercises low-contrast PNG OCR, JPEG OCR, scanned PDF OCR, TIFF OCR, two sheets in an XLSX workbook, legacy XLS, CSV, a digital multi-page PDF, and malformed bytes disguised as a PDF.

| Metric | Observed result |
|---|---:|
| Exact field matches | 96 of 96 (100%) |
| Successfully parsed files | 11 of 12 (91.67%) |
| Files rejected | 1 of 12 (8.33%) |
| Expected process-or-reject outcomes | 12 of 12 |
| Median over processed files | 15 ms |
| Wall time for the fixture run | 3.277 seconds |
| Separate 1,000-page digital PDF | 503 ms |

The intentionally corrupt file accounts for the rejected input. OCR cases took 436–1,170 ms each in this run. Warm engine reuse and the small fixture set influence those results. The 1,000-page PDF contains an invoice and short repeated supporting pages, and its load result applies only to this test. It does not benchmark a 1,000-page scan.

Cross-document checks measured agreement between the PDF and spreadsheet, recognition of an identical invoice copy, and conflicts where the recorded totals differ. The 100% extraction figure is specific to these generated layouts and the eight scored fields. It does not measure item-level extraction accuracy or accuracy on unseen real invoices.
