# Architecture and API

```mermaid
flowchart LR
  User[Reviewer] --> UI[React document workspace]
  UI -->|Vercel browser mode| Store[(IndexedDB)]
  UI -->|Local service mode| API[Express REST API]
  API --> Database[(SQLite WAL)]
  Store ---> Worker[Web Worker]
  Database ---> WorkerLocal[Node worker thread]
  Worker --> Pipeline[Shared document processing and validation]
  WorkerLocal --> Pipeline
  Pipeline --> PDF[PDF.js text and page rendering]
  Pipeline --> OCR[Tesseract LSTM OCR]
  Pipeline --> Sheets[SheetJS parser]
  Pipeline --> Results[Structured invoices, text, validation, provenance]
  Results --> UI
```

## Processing

PDF text is reconstructed in reading order, page by page. Scanned pages fall back to Tesseract after rendering. The local API uses Poppler to rasterize scanned PDFs and uses the same OCR model as the browser. Images are decoded, checked for dimensions, and rendered on white at a bounded scale for OCR. TIFF pages are decoded separately. Spreadsheet headers are mapped to invoice fields and matching rows are grouped. Unavailable fields are emitted as JSON null and remain in the review queue.

Amounts are normalized and validated in minor units. Reconciliation groups documents by invoice number and rejects matches when both supplier names are known and disagree. Results show value conflicts, possible duplicate documents, partial matches, and cross-checked files. Keyword search uses exact normalized tokens. Concept search expands a small controlled vocabulary for accounting and office purchases, supports offline review, and is limited to concepts in that vocabulary.

The preview runs inside one browser origin. Web Locks serialize queue ownership across tabs where supported. In local REST mode a single Node process owns the queue, and on restart any interrupted document is queued again. The source persists before the worker starts. Each edit is checked against the record revision and produces an audit entry.

## Local database schema

| Table | Key | Stored data |
|---|---|---|
| `document` | `id` text UUID | Source bytes and JSON record containing filename, format, size, lifecycle state, progress, timestamps, extracted text, invoices and evidence, revision, and audit history. Stored generated columns for state and creation time index the queue. |
| IndexedDB `records` | `id` text UUID | Equivalent JSON record in the hosted browser workspace. |
| IndexedDB `sources` | Record UUID | Original File object. New files and records are written in a single IndexedDB transaction. |

The cross-document review results are derived from current invoice records on reads. Reconciliation is recomputed after a correction so all affected documents show current status.

## REST endpoints

Base URL `http://127.0.0.1:4174/api`.

| Method | Path | What it returns |
|---|---|---|
| GET | `/health` | Service health |
| POST | `/documents` | Accepts multipart `documents` files and returns queued IDs with HTTP 202 |
| GET | `/documents?q=freight&mode=semantic&status=review` | Filtered document summaries |
| GET | `/documents/:id` | Status, extracted text, structured invoices, issues, matches, and history |
| GET | `/documents/:id/source` | Original bytes as an attachment |
| PATCH | `/documents/:id/invoices/:index` | Revalidates a record after a revision-checked correction |
| POST | `/documents/:id/retry` | Requeues a failed document using the retained original |

Example upload:

```sh
curl -F documents=@public/samples/studio-INV-1049.pdf http://127.0.0.1:4174/api/documents
```

The correction accepts a zero-based invoice index and a body such as `{"changes":{"total":264},"revision":2}`. Retrieve the current revision from the detail endpoint before editing.

## Reliability and boundaries

- File signatures are checked before parsing. Disguised and corrupt files enter a failed state with a visible error.
- PDFs disable dynamic evaluation. XLSX archive size and entries, spreadsheet rows, PDF pages, image dimensions, upload count, and byte size are bounded.
- The REST listener is loopback-only and rejects remote browser origins. The hosted app sends no invoice content to the Vercel server or to an OCR API.
- OCR and extraction are tuned for conventional English invoices. Complex layouts, mixed languages, password-protected PDFs, nested tables, and high-volume concurrent production workloads need more coverage.
