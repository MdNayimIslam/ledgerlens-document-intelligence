# Evaluation

Run `npm run evaluate` from the repository root. See the [machine-readable run](evaluation.json) and [labelled examples](../scripts/fixtures.mjs). Timings come from a single local Node run. The fixture timer starts after generation and includes worker initialization within the OCR library and termination. It excludes the separate digital load test, database operations, upload time and the UI.

| Metric | Observed result |
|---|---:|
| Exact invoice field matches | 112 of 112 (100%) |
| Exact ordered line-item lists | 14 of 14 |
| Successfully processed files | 13 of 14 (92.86%) |
| Files rejected | 1 of 14 (7.14%) |
| Expected process-or-reject outcomes | 14 of 14 |
| Median processing time for successful files | 4 ms |
| Total fixture run | 2.736 seconds |
| Separate 1,000-page PDF with 1,000 distinct invoice IDs | 696 ms |

The synthetic dataset includes labelled digital PDFs, a faded PNG, a JPEG with absent tax, a scanned PDF, a TIFF, two sheets in one XLSX, a legacy XLS, two CSV layouts, a two-column receipt with an additional due date, and a deliberately corrupted PDF. The alternate CSV uses receipt and vendor labels, zero tax and two lines. The corrupt file accounts for the rejection. Processing means producing a result, even when the document needs human review. OCR cases took 340–1,021 ms individually, with engine reuse.

Each expected invoice contributes eight comparisons for number, date, supplier, customer, subtotal, tax, total and currency. The missing tax must stay null. Ordered item lists are scored separately, including description, quantity, unit price and amount. The tests also assert invoice counts and check whether invalid totals, duplicate documents and conflicting registers trigger review.

The 1,000-page PDF uses a repeating digital template with a distinct invoice number per page. This measures extraction with no OCR. The small generated set shares layouts with the developer's tests. It cannot estimate performance on unseen real documents, 1,000 scanned pages or concurrent users.
