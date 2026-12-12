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
  UI -->|Document worker failure only| Fallback[In-page processing]
  Fallback --> Pipeline
  Pipeline --> PDF[PDF.js text and page rendering]
  Pipeline --> OCR[Tesseract LSTM OCR]
  Pipeline --> Labels[Local field classifier and strict value parsers]
  Pipeline --> Sheets[SheetJS parser]
  Pipeline --> Results[Structured invoices, text, validation, provenance]
  Results --> UI
```

## Processing

PDF text is reconstructed in reading order, page by page. Pages with fewer than 20 alphanumeric characters fall back to Tesseract after rendering. When native text lacks common subtotal, quantity and total labels, PDF.js also checks for a raster image of at least 90,000 pixels. The OCR pass retains native lines, omits repeated native text and preserves additional scan evidence. This heuristic can miss smaller or tiled scans. On macOS, a standalone Poppler installation without a font configuration gets a temporary job-scoped configuration. The local API uses Poppler to rasterize scanned PDFs and uses the same OCR model as the browser. Images are decoded, checked for dimensions, and rendered on white at a bounded scale for OCR. TIFF pages are decoded separately. Spreadsheet headers are mapped to invoice fields and matching rows are grouped. Unavailable fields are emitted as JSON null and remain in the review queue.

Amounts are normalized and validated in minor units. Reconciliation groups documents by invoice number and rejects matches when both supplier names are known and disagree. Results show value conflicts, possible duplicate documents, partial matches, and cross-checked files. Keyword search uses exact normalized tokens. Both modes match structured invoice identifiers in full. Files without a recognized identifier fall back to tokenized source text and filename stems. Identical rows with matching invoice and item data remain in the extracted item list. Reviewers see source row numbers and must verify the repeated entries. Arithmetic checks remain independent. Concept search uses sparse term vectors built from a small, transparent domain corpus in [semantic.mjs](../src/semantic.mjs). It sums exact token weights (4) and the best related token cosine similarity (at least 0.4) for unmatched query words. It works offline, including courier/freight and diesel/petrol matching. The vocabulary is bounded and does not provide open-domain language understanding.

The preview runs inside one browser origin. Web Locks serialize queue ownership across tabs where supported. Each tab releases its lock after the current batch. An idle tab cannot monopolize new uploads. If a browser worker crashes, the same file is processed in the page using the same parsers and local OCR assets. In local REST mode a single Node process owns the queue, and on restart any interrupted document is queued again. The source persists before the worker starts. Each edit is checked against the record revision and produces an audit entry.

## Evidence and review

- The parser preserves the source page range or sheet and row. A reviewer can render PDF pages and PNG/JPEG originals locally. TIFF and workbook originals remain downloadable.
- The [heading classifier](../src/labels.mjs) represents English training labels as word and character-trigram sets. For unknown labels, it uses the nearest label by cosine similarity. It abstains below 0.81 similarity or a 0.12 lead over the next class. The value must still pass the type parser. No model generates missing invoice values.
- Inexact heading matches and character substitutions need review. OCR uses the lowest page confidence in a grouped invoice. A score below 75 requires source verification. These are heuristic thresholds. OCR scores do not estimate the probability that an invoice is correct.
- The cross-check compares normalized line items independently of order. Missing evidence yields a partial match. The UI shows the difference between the two totals only if the currencies agree. Corrections require an explicit save. Scalar changes retain before and after values. Item edits retain counts, and the history window holds 100 events.
- Invoice and item amounts support two decimal places. Yen totals with fractional amounts are flagged. Discounts, withholding and shipping outside the listed items may require manual review.

## Local database schema

| Table | Key | Stored data |
|---|---|---|
| `document` | `id` text UUID | Source bytes and JSON record containing filename, format, size, lifecycle state, progress, timestamps, extracted text, invoices and evidence, per-document validation errors, revision, and audit history. Stored generated columns for state and creation time index the queue. |
| IndexedDB `records` | `id` text UUID | Equivalent JSON record in the hosted browser workspace. |
| IndexedDB `sources` | Record UUID | Original File object. New files and records are written in a single IndexedDB transaction. |

The worker saves a validation snapshot after extraction and each correction in `validationErrors`. The cross-document review results are derived from current invoice records on reads. Reconciliation is recomputed after a correction so all affected documents show current status.

## REST endpoints

Base URL `http://127.0.0.1:4174/api`.

| Method | Path | What it returns |
|---|---|---|
| GET | `/health` | Service health |
| GET | `/progress` | Lightweight queue IDs, live status and progress for active documents |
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

## Operational limits

The API and browser queue process one document at a time. Keyword and vector matching scan local records, and the reconciliation join runs on the current workspace. Groups over 100 occurrences of a single invoice number are flagged for manual verification to bound pair comparisons. For sustained concurrent use, isolate tenants, move originals into encrypted object storage, add a durable task broker with per-page checkpoints, and index invoice keys and search vectors in a shared database. The prototype has no public REST listener or user accounts.
