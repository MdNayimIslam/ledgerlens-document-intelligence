# Evaluation

Run `npm run evaluate` from the repository root. See the [machine-readable run](evaluation.json) and [labelled examples](../scripts/fixtures.mjs). Timings come from a single local Node run. The fixture timer starts after generation and includes worker initialization within the OCR library and termination. It excludes the separate digital load test, database operations, upload time and the UI.

| Metric | Observed result |
|---|---:|
| Exact invoice field matches | 104 of 104 (100%) |
| Exact ordered line-item lists | 13 of 13 |
| Successfully processed files | 12 of 13 (92.31%) |
| Files rejected | 1 of 13 (7.69%) |
| Expected process-or-reject outcomes | 13 of 13 |
| Median processing time for successful files | 5.5 ms |
| Total fixture run | 2.765 seconds |
| Separate 1,000-page PDF with 1,000 distinct invoice IDs | 699 ms |

The synthetic dataset includes labelled digital PDFs, a faded PNG, a JPEG with absent tax, a scanned PDF, a TIFF, two sheets in one XLSX, a legacy XLS, two CSV layouts and a deliberately corrupted PDF. The alternate CSV uses receipt and vendor labels, zero tax and two lines. The corrupt file accounts for the rejection. Processing means producing a result, even when the document needs human review. OCR cases took 335–1,020 ms individually, with engine reuse.

Each expected invoice contributes eight comparisons for number, date, supplier, customer, subtotal, tax, total and currency. The missing tax must stay null. Ordered item lists are scored separately, including description, quantity, unit price and amount. The tests also assert invoice counts and check whether invalid totals, duplicate documents and conflicting registers trigger review.

The 1,000-page PDF uses a repeating digital template with a distinct invoice number per page. This measures extraction with no OCR. The small generated set shares layouts with the developer's tests. It cannot estimate performance on unseen real documents, 1,000 scanned pages or concurrent users.
