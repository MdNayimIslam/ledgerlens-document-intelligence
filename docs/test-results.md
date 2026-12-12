# Test results

`npm test` passed all eight tests in Node.js 24.

| Check | Result |
|---|---|
| Extraction from labeled invoice text and line-item rows | Passed |
| US and European amount formats with rejection of invalid OCR output | Passed |
| Missing fields and ambiguous dates | Passed |
| Subtotal, tax, total and line-item validation | Passed |
| Cross-format reconciliation, duplicates and conflicts | Passed |
| Concept search using related vocabulary | Passed |
| Correction audit evidence and stale revisions | Passed |
| REST batch queue, extraction, search, editing, original download, rejected remote origins and reprocessing | Passed |

Headless Chrome checks covered processing the sample PDFs, XLSX and CSV, making a correction that cleared the cross-document conflict, OCR on a faded image and scanned PDF, and rejection of a damaged input. The production build was also checked at a 390 CSS-pixel viewport for page overflow and after reloading for workspace persistence.

The [recorded walkthrough](../public/walkthrough.mp4) demonstrates upload, review, correction, PDF-to-Excel comparison, OCR and concept search. See the [evaluation](evaluation.md) for measured accuracy and timing.
