# Verification

Run `npm test` with Node.js 24 and Poppler on the PATH. The suite contains 28 tests. See the [test runner output](test-run.txt) for the latest recorded outcome.

| Coverage | Tests |
|---|---:|
| [Extraction, validation, reconciliation, search and corrections](../tests/invoice.test.mjs) | 12 |
| [Real PDF, OCR and workbook pipelines plus damaged input](../tests/pipeline.test.mjs) | 14 |
| [REST queue, retry, origins, conflicting edits, source download and SQLite restart](../tests/api.test.mjs) | 2 |

The [recording](../public/walkthrough.mp4) shows the initial upload, review, correction, PDF-to-Excel comparison, OCR and concept search. The current build adds line-item editing and a walkthrough link in the workspace guide. The [evaluation](evaluation.md) reports extraction and speed separately.
