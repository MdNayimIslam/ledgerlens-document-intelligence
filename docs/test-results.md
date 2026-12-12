# Verification

Run `npm test` with Node.js 24 and Poppler on the PATH. The suite contains 67 tests. See the [test runner output](test-run.txt) for the latest recorded outcome.

| Coverage | Tests |
|---|---:|
| [Dashboard counts, filtering, amount sorting, pagination and invoice lookup](../tests/library.test.mjs) | 8 |
| [Cross-tab scheduling, worker recovery, stale events and invalid documents](../tests/dispatch.test.mjs) | 5 |
| [Extraction, validation, reconciliation, search and corrections](../tests/invoice.test.mjs) | 13 |
| [Real PDF, OCR and workbook pipelines plus damaged input](../tests/pipeline.test.mjs) | 15 |
| [REST queue, retry, origins, conflicting edits, source download and SQLite restart](../tests/api.test.mjs) | 4 |
| [Mixed scans, ID collisions, alternate tables, duplicate rows, dates and review](../tests/acceptance.test.mjs) | 7 |
| [Conflicting evidence, review workflow, local classification and XLSX round trip](../tests/review.test.mjs) | 15 |

The [walkthrough](../public/walkthrough.mp4) uses captioned screen captures from the working browser build. It covers PDF-to-Excel comparison, manual correction, history, OCR, concept and exact search, alternate invoice layouts, duplicate review, large-PDF navigation and export.

## Regression verification

The four previously failing examples now pass. The seven targeted tests include controls for different items, valid repeated lines and ISO dates. An additional REST test sends the six files together, checks both lookup modes, verifies the source numbers, and resolves the CSV warning with a revision-checked edit.

| Case | Chrome and local REST result |
|---|---|
| Mixed scan | INV-1053, USD 231. The browser reported 95% OCR confidence. |
| NX-10 versus NX-100 | The NX-10 search returned the two conflicting PDFs only. |
| Service table | Two units at BDT 600 with a BDT 1,200 line amount. |
| Repeated CSV | Rows 2 and 3 reported. Removing the extra item and confirming cleared the warning and arithmetic error. |

A browser run including the additional 1,000-page PDF exported six workbook sheets. Reopening the XLSX yielded 14 documents, 1,014 invoices, 1,014 items, five review entries, four comparisons and 44 history entries. These are functional checks, separate from the [benchmark](evaluation.md).

## Two-tab browser check

Two Chrome tabs opened the same empty browser workspace on a local preview of the production build. One ran **Try OCR** while the other loaded the five-file sample batch. Both tabs ended with seven documents, five validated, two requiring review, and zero failed. The two flags were the intentionally inconsistent register and PDF. The scanned PDF produced INV-1055 (USD 121) and the faded PNG produced INV-1053 (USD 231). The XLSX export triggered a download. The Vercel demo also returned both invoice numbers and amounts after an outdated tab was refreshed. When upgrading from an older version, reload all pre-existing tabs once so the old page releases its queue lock.

## Interface review

The current release has top navigation and a light/dark appearance switch. Chrome layout checks on the new interface covered 320, 375, 390, 651, 801 and 1024 CSS pixels and the desktop viewport. Both themes, the review drawer and the comparison view were inspected. The theme preference stays on the device.

## Large document review exercise

In a clean local Chrome preview, one synthetic PDF yielded 1,000 invoices and zero OCR pages. The inspector reported 2,996 ms of processing time. That figure excludes file selection, upload and rendering. Only LL-87 and LL-998 were marked for review. Each had a USD 10 subtotal and USD 1 tax but a USD 12 total. The inspector opened page 87. **Next flagged invoice** selected 998, an exact search for LL-1000 displayed page 1,000 and the page controls jumped to 449 and back to 1,000. The [downloadable fixture](../public/samples/LL-1000-test.pdf) was checked against the tested file for identical text on all pages. Recreate it with `node scripts/review-fixture.mjs`.

This is a repeatable navigation check using digital text. Scanned pages, unfamiliar layouts and different machines may take much longer. This exercise is separate from the evaluation dataset.

## Sample isolation and export checks

The review tests verify that built-in examples cannot create false matches with uploaded invoices and that the workbook reports each document's origin. A full filename such as `studio-INV-1049.pdf` now works in both search modes. In Chrome, the export button stayed disabled while a new query was pending. The demo correction survived a reload and the workbook contained all six sheets.
