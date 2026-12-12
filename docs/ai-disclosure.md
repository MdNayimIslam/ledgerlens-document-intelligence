# AI-assisted development disclosure

This assessment was developed with OpenAI Codex. Assistance covered planning, writing and reviewing source code, creating fictitious test fixtures, running tests, debugging, documenting results, and preparing the walkthrough. Generated source and metrics are included for review and reproduction.

The following are English summaries of the implementation goals, not a verbatim chat transcript. The follow-up review request was “valo kore sob kisu deeply check koro” (check everything carefully).

- Implement the provided invoice document-intelligence assessment with a React workspace and a REST API. Include format detection, OCR, structured fields, evidence, validation, and cross-document reconciliation. Preserve missing and uncertain values as null.
- Build a queue that reports progress, retains originals for retries, and records corrections. Keep files local in the hosted demonstration and provide an independently runnable REST service with persistent local storage.
- Test a labeled set of fictitious invoices across PDF, PNG, JPEG, TIFF, XLSX, XLS, and CSV. Record exact field matches, observed failures, and actual measured wall time. Run a separate digital PDF load test.
- Verify the correction, reconciliation, search, and OCR flow in Chrome, including a mobile-sized viewport. Document meaningful limitations.

At runtime, Tesseract uses a trained LSTM recognition model. Invoice fields use strict value parsers and a local nearest-neighbour heading classifier. The training vocabulary, decision thresholds and tests are in the repository. The application does not send documents to a hosted language model and uses no runtime LLM prompts.


The latest follow-up prompt was “ami chai sob theke advance and best hobe eita er theke R valo hobe na valo kore khuje khuje vul ber koro and eitake advance koro.” It requested a thorough defect search and improvements. Codex used synthetic examples to identify parsing, currency, comparison and reporting errors, added review tools, and verified the resulting application. The developer-generated evaluation set is not an independent external benchmark.

The interface follow-ups requested a more polished design and more advanced functionality (“aro perfect desing koro and advance koro”). Codex assisted with the dashboard, original-document comparison, navigation, synthetic review exercise and tests. The chart uses the active workspace counts.

The final QA prompts were “ekhon dekho ei pdf e ja chaise sob ase kina and al function thik vabe kaj korse kina ek ek kore tumi nije try koro” and “all prblm thik koro”. Codex assisted with independent synthetic cases, fixes for mixed scans, identifiers, service tables and repeated rows, test execution, documentation, and the edited walkthrough assembled from actual browser captures. These additional files are regression examples and are excluded from the labelled benchmark.

After a live review, the request “sob thik koro tahole” asked for remaining issues to be fixed. Codex helped isolate sample invoices from user uploads, clarify the practice discrepancy, fix filename searches, guard exports during a search, and add regression tests.
