# Verification

Run `npm test` with Node.js 24 and Poppler on the PATH. The suite contains 57 tests. See the [test runner output](test-run.txt) for the latest recorded outcome.

| Coverage | Tests |
|---|---:|
| [Dashboard counts, filtering, amount sorting, pagination and invoice lookup](../tests/library.test.mjs) | 8 |
| [Cross-tab scheduling, worker recovery, stale events and invalid documents](../tests/dispatch.test.mjs) | 5 |
| [Extraction, validation, reconciliation, search and corrections](../tests/invoice.test.mjs) | 13 |
| [Real PDF, OCR and workbook pipelines plus damaged input](../tests/pipeline.test.mjs) | 15 |
| [REST queue, retry, origins, conflicting edits, source download and SQLite restart](../tests/api.test.mjs) | 3 |
| [Conflicting evidence, review workflow, local classification and XLSX round trip](../tests/review.test.mjs) | 13 |

The [recording](../public/walkthrough.mp4) shows the initial upload, review, correction, PDF-to-Excel comparison, OCR and concept search. The recording predates the side-by-side comparison, original preview and audit export. In the updated browser build, one PDF and one workbook disagreed by USD 14. A manual correction cleared both flags and preserved the previous total. A faded PNG and scanned PDF processed successfully. The documents view, comparison view and inspector fit a 390-pixel viewport during the check. The [evaluation](evaluation.md) reports extraction and speed separately.

## Two-tab browser check

Two Chrome tabs opened the same empty browser workspace on a local preview of the production build. One ran **Try OCR** while the other loaded the five-file sample batch. Both tabs ended with seven documents, five validated, two requiring review, and zero failed. The two flags were the intentionally inconsistent register and PDF. The scanned PDF produced INV-1055 (USD 121) and the faded PNG produced INV-1053 (USD 231). The XLSX export triggered a download. The Vercel demo also returned both invoice numbers and amounts after an outdated tab was refreshed. When upgrading from an older version, reload all pre-existing tabs once so the old page releases its queue lock.

## Interface review

The current release has top navigation and a light/dark appearance switch. The recorded demo shows the previous navigation. Chrome layout checks on the new interface covered 320, 375, 390, 651, 801 and 1024 CSS pixels and the desktop viewport. Both themes, the review drawer and the comparison view were inspected. The theme preference stays on the device.

## Large document review exercise

In a clean local Chrome preview, one synthetic PDF yielded 1,000 invoices and zero OCR pages. The inspector reported 2,996 ms of processing time. That figure excludes file selection, upload and rendering. Only LL-87 and LL-998 were marked for review. Each had a USD 10 subtotal and USD 1 tax but a USD 12 total. The inspector opened page 87. **Next flagged invoice** selected 998, an exact search for LL-1000 displayed page 1,000 and the page controls jumped to 449 and back to 1,000. The [downloadable fixture](../public/samples/LL-1000-test.pdf) was checked against the tested file for identical text on all pages. Recreate it with `node scripts/review-fixture.mjs`.

This is a repeatable navigation check using digital text. Scanned pages, unfamiliar layouts and different machines may take much longer. This exercise is separate from the evaluation dataset.
