# Verification

Run `npm test` with Node.js 24 and Poppler on the PATH. The suite contains 47 tests. See the [test runner output](test-run.txt) for the latest recorded outcome.

| Coverage | Tests |
|---|---:|
| [Worker recovery, stale events and invalid documents](../tests/dispatch.test.mjs) | 3 |
| [Extraction, validation, reconciliation, search and corrections](../tests/invoice.test.mjs) | 13 |
| [Real PDF, OCR and workbook pipelines plus damaged input](../tests/pipeline.test.mjs) | 15 |
| [REST queue, retry, origins, conflicting edits, source download and SQLite restart](../tests/api.test.mjs) | 3 |
| [Conflicting evidence, review workflow, local classification and XLSX round trip](../tests/review.test.mjs) | 13 |

The [recording](../public/walkthrough.mp4) shows the initial upload, review, correction, PDF-to-Excel comparison, OCR and concept search. The recording predates the side-by-side comparison, original preview and audit export. In the updated browser build, one PDF and one workbook disagreed by USD 14. A manual correction cleared both flags and preserved the previous total. A faded PNG and scanned PDF processed successfully. The documents view, comparison view and inspector fit a 390-pixel viewport during the check. The [evaluation](evaluation.md) reports extraction and speed separately.
