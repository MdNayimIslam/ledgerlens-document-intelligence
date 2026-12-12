# AI-assisted development disclosure

This assessment was developed with OpenAI Codex. Assistance covered planning, writing and reviewing source code, creating fictitious test fixtures, running tests, debugging, documenting results, and preparing the walkthrough. Generated source and metrics are included for review and reproduction.

The following are English summaries of the implementation goals, not a verbatim chat transcript. The follow-up review request was “valo kore sob kisu deeply check koro” (check everything carefully).

- Implement the provided invoice document-intelligence assessment with a React workspace and a REST API. Include format detection, OCR, structured fields, evidence, validation, and cross-document reconciliation. Preserve missing and uncertain values as null.
- Build a queue that reports progress, retains originals for retries, and records corrections. Keep files local in the hosted demonstration and provide an independently runnable REST service with persistent local storage.
- Test a labeled set of fictitious invoices across PDF, PNG, JPEG, TIFF, XLSX, XLS, and CSV. Record exact field matches, observed failures, and actual measured wall time. Run a separate digital PDF load test.
- Verify the correction, reconciliation, search, and OCR flow in Chrome, including a mobile-sized viewport. Document meaningful limitations.

At runtime, Tesseract uses a trained LSTM recognition model. Invoice fields are extracted using documented parsers and rules. The application does not send documents to a hosted language model and uses no runtime LLM prompts.
