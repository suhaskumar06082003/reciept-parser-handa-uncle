# Receipt Parser

## What is this?

A full-stack TypeScript web app that accepts a photo of a receipt, sends it to Claude (via the Anthropic API with vision), and returns structured data: merchant name, date, line items, and total. The extracted data lands in a SQLite database and is immediately editable in the browser — every field can be corrected inline before saving. The stack is intentionally minimal: Express backend, React + Vite frontend, `better-sqlite3` for persistence, no ORM, no queue, no auth. It does one thing and stores the result locally.

---

## Setup

### Requirements

- Node 18+
- An Anthropic API key with access to `claude-sonnet-4-20250514`

### Steps

```bash
# 1. Install all dependencies (root + backend + frontend)
npm run install:all

# 2. Copy the env template and add your key
cp .env.example .env
```

Open `.env` and set:

```
ANTHROPIC_API_KEY=sk-ant-...
```

```bash
# 3. Start both servers concurrently
npm run dev
```

| Service  | URL                   |
|----------|-----------------------|
| Frontend | http://localhost:5173 |
| Backend  | http://localhost:3001 |

The Vite dev server proxies `/api/*` and `/uploads/*` to the backend, so there are no CORS issues during development.

---

## Environment variables

| Variable          | Required | Description                                      |
|-------------------|----------|--------------------------------------------------|
| `ANTHROPIC_API_KEY` | Yes    | API key from console.anthropic.com               |
| `PORT`            | No       | Backend port (default: `3001`)                   |
| `DB_PATH`         | No       | Absolute path for the SQLite file (default: `backend/receipts.db`) |

---

## Tradeoffs

### Line items definition

Line items contain only individually priced items — not subtotals, tax, tip, or discounts. Those are excluded from the array and captured only in `total`.

The alternative (include everything) sounds more complete but creates problems in the edit UI: if tax is a line item, does editing it update the total? Does deleting it mean the total is now wrong? By keeping the array clean, the total is the single source of truth for what was actually charged, and the edit UI stays simple — rows are items, not accounting entries. Tax and tip are derivable from `(total - sum(line_items))` if needed.

### Fail loudly, don't retry

When the LLM returns unparseable output, the API returns 422 with the raw text rather than silently retrying. Retrying masks prompt problems — if the model is consistently failing to return valid JSON for a given image type, a retry loop hides that signal. Logging and surfacing the raw output makes it immediately obvious whether the issue is the prompt, the image quality, or a model regression. The user can decide whether to try again with a better photo.

### No streaming

The parse endpoint waits for the full Anthropic response before responding. For a receipt parse (typically 2–4 seconds), streaming adds complexity with no meaningful UX improvement — a spinner is fine. Streaming would matter for a chat interface or long documents; it doesn't here.

---

## Where the LLM is used

Only in the parsing step: `POST /api/receipts` in `backend/src/routes/receipts.ts`. The image is read as base64 and sent to `claude-sonnet-4-20250514` with a system prompt that specifies the exact JSON schema to return. The raw model output is stored in `raw_llm_output` alongside the parsed fields, which makes debugging regressions straightforward — you can always see exactly what the model said.

Everything else (editing, saving, listing) is plain CRUD with no AI involvement.

---

## What I'd do with another week

- **Per-field confidence scoring.** The current confidence field is a single `high/medium/low` for the whole receipt. More useful would be flagging individual fields — e.g. "date is uncertain, merchant is high confidence" — so the edit UI can highlight just the fields that need attention instead of alarming the user about the whole receipt.
- **Categories and tagging.** Let users tag receipts (meals, travel, office supplies) and filter/group the list by tag. Useful immediately for expense reporting.
- **CSV export.** The most common downstream action for receipt data is "get it into a spreadsheet." A one-click export of the receipts table (with line items flattened or in a separate sheet) would close that loop without needing any external integration.
- **Better mobile edit layout.** The current two-column layout (image + form) collapses to stacked on mobile, which works but isn't optimised — the image takes up too much vertical space before you can reach the fields. A collapsible image panel or a tab-based layout would help on small screens.

---

## Pushback on the spec

The spec says "save the corrected version" and notes that SQLite/JSON is acceptable storage. That's fine for the scope here, but it raises a question worth asking before finalising the schema: **where does the saved data need to go?**

Storing structured receipt data in a local SQLite file is a reasonable starting point, but for a tool described as a "financial co-pilot" the data needs to be somewhere useful downstream — a spreadsheet, an accounting system, a personal finance API. The schema decisions that seem minor now (how line items are structured, whether totals include tax, what the date format is) become painful migrations later if the answer is "actually it needs to sync to QuickBooks."

Before building out the storage layer further, I'd want to know: is the primary use case personal expense tracking, business bookkeeping, or something else? That answer changes whether the right next step is CSV export, a Plaid-style API integration, or a multi-user setup with shared receipt pools.

---

## Project structure

```
/
├── backend/
│   ├── src/
│   │   ├── index.ts          # Express entry point, static /uploads serving
│   │   ├── db.ts             # SQLite setup, Zod schemas, CRUD helpers
│   │   └── routes/
│   │       └── receipts.ts   # POST parse, GET list/detail, PATCH update
│   ├── package.json
│   └── tsconfig.json
├── frontend/
│   ├── src/
│   │   ├── App.tsx           # Router
│   │   └── pages/
│   │       ├── UploadPage.tsx
│   │       ├── ReceiptPage.tsx
│   │       └── ReceiptsListPage.tsx
│   ├── index.html
│   ├── vite.config.ts
│   └── tsconfig.json
├── uploads/                  # Uploaded images (gitignored)
├── .env.example
└── package.json              # Root — runs both servers via concurrently
```
