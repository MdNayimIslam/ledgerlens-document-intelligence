# LedgerLens

**AI-Powered Document Intelligence System** · Care Guide AI Engineer assessment · Md Nayim Islam

LedgerLens extracts structured invoice data from batches of documents, checks totals and matches against other sources, and lets a reviewer correct uncertain values. Sample files use fictional organizations and invoice data.

## Review the application

1. Open the [live Vercel demo](https://ledgerlens-document-intelligence.vercel.app), or run the React application locally.
2. Select **Load sample batch**. The workspace processes five actual sample uploads, including a multi-sheet XLSX, a multi-page PDF, and a CSV.
3. Open **Reconciliation**. The register and PDF for INV-1049 differ by USD 14. Choose **Review sample PDF** and open **Source** to compare the original with the extracted text.
4. Return to **Invoice fields**. Choose **Review calculated total**, verify USD 264 against the register, then save. Check **History** for the change from 250 to 264. Both pairs now agree.
5. Choose **Try OCR** for a faded PNG and a scanned PDF. Inspect the page source and OCR confidence. In **Concept** mode, search for `freight` to find logistics and transport records.
6. **Export audit XLSX** downloads six sheets covering the selected documents, their invoices, line items, exceptions, reconciliation and change log. Individual invoices are also available as JSON from the inspector.

Built-in samples only reconcile with other samples. Uploaded documents reconcile with other uploads. The Documents worksheet labels each file as Sample or Upload. Search by exact filename or invoice ID. Export pauses while the search is pending.

The current release uses top navigation and a light/dark theme switch. The one-minute walkthrough uses captioned screen captures of the current Chrome build. Watch the [recorded walkthrough](https://ledgerlens-document-intelligence.vercel.app/walkthrough.mp4) or open the [repository copy](public/walkthrough.mp4). See [design and REST API](docs/architecture.md), [measurement method and results](docs/evaluation.md), [raw evaluation data](docs/evaluation.json), [test results](docs/test-results.md), and [the AI-assisted development disclosure](docs/ai-disclosure.md).

## Reproduce the additional review cases

Upload all six synthetic files in [tests/fixtures](tests/fixtures) in a fresh workspace. These examples are separate from the labelled benchmark.

- Both search modes return two files for `NX-10`. The third PDF has ID `NX-100` and a different total comparison group.
- The header above the scanned image in `scan-with-stamp.pdf` stays searchable. The invoice beneath it yields INV-1053 and USD 231.
- Open `service.pdf` to see two units of a service priced at BDT 600 each.
- Open `repeat.csv`. The warning identifies rows 2 and 3. Compare the rows before removing an item or confirming a legitimate repetition. Checking the verification box does not override arithmetic errors.

Existing workspaces keep their stored results and manual edits. For a fresh extraction of an older file, use an isolated workspace such as a new browser profile.

## Review at scale

[Download the 1,000-page synthetic PDF](https://ledgerlens-document-intelligence.vercel.app/samples/LL-1000-test.pdf) and upload it once to a fresh workspace. The two deliberate arithmetic errors are on pages 87 and 998. Use **Next flagged invoice** to switch between them. With more than eight invoices in a document, search by exact invoice ID. A duplicate ID requires manual selection.

The overview counts documents. One PDF can contain many invoices. Choose a status in the legend to narrow the document list. The table displays 20 documents per page and exports all matching rows. Sorting by total groups currencies separately without converting amounts. On wide screens, inspect PDF pages or original spreadsheet cells next to the editable fields. For spreadsheet invoices spanning several rows, the preview shows the first source row. On phones, switch to **Source** for the original.

## Run locally

**Requirements:** Node.js 22.16+ or 24 LTS, npm, and Poppler (`pdftoppm`) for scanned PDFs in the local REST server. On macOS use `brew install poppler`. On Debian or Ubuntu install `poppler-utils`. The browser workspace does not use a local Poppler executable.

```sh
npm ci
npm run local
```

Open [the local app](http://127.0.0.1:4174) and check for **Local API workspace**. This command builds React and serves it alongside the API and SQLite on one loopback port. Use Ctrl+C to stop it.

For development with hot reload, start `npm run api` in one terminal. In a second terminal

```sh
npm run dev
```

Open the URL printed by Vite. With `npm run api` active, React uses the local REST service. Otherwise the workspace runs locally in the browser. Node 22 may print an experimental SQLite warning. The Express server listens only on loopback and stores uploads and results in `data/ledgerlens.sqlite`.

## Verify the project

```sh
npm test
npm run evaluate
npm run build
```

The suite uses an ephemeral localhost port to exercise the real REST interface. The evaluation uses the same document-processing code as the local queue. The dataset is generated by `scripts/fixtures.mjs`, which also generates the files under `public/samples`.

## Deployment and privacy

The Vercel build publishes the browser workspace. React uses IndexedDB for documents and a Web Worker for PDF parsing and OCR. Originals, corrections, and extracted text stay in the user's browser. The English OCR model is served with the application and no third-party API key is needed. The local REST service and its SQLite database run on the user's computer.

This prototype supports English invoice layouts and flags missing or ambiguous values for review. It handles up to 40 MB per document, 12 files and 80 MB per batch, and up to 1,200 pages per PDF. Rates measured on the generated fixture set describe that set. Throughput for large collections of low-quality scanned pages and unattended multi-user operation would require separate testing, shared storage, account authentication, and a continuously running job service.
