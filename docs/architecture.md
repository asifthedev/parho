# Architecture

## Overview

```
Browser (Next.js client)                     Server (Next.js route handlers)            Services
├─ PDF.js renders the book                   ├─ /api/translate  (NDJSON stream)   ──►   Gemini
├─ IndexedDB caches PDFs and pages           ├─ /api/explain    (Explain, Ask AI) ──►   Gemini
├─ uploads/downloads PDFs with signed URLs ──┼──────────────────────────────────────►   S3-compatible storage
└─ Talk: WebRTC/WebSocket voice call   ──────┼─ /api/voice/token (one-time token) ──►   ElevenLabs
                                             └─ Prisma                             ──►   MongoDB
```

## Folders

| Path | What is in it |
| --- | --- |
| `src/app` | Next.js App Router: the single page (`page.tsx`), layout and every API route under `src/app/api`. |
| `src/components` | Screens (`App`, `Library`, `Reader`, `Settings`, `Admin`), the reader panel, the home page (`landing/`) and shadcn/ui primitives (`ui/`). |
| `src/lib` | Logic shared by routes and components. Files used by both sides have no server imports. |
| `prisma/schema.prisma` | Database models. |
| `tests/unit` | Vitest unit tests for the pure logic in `src/lib`. |
| `tests/e2e`, `tests/security` | Scripts that run against a dev server. |
| `docker/`, `Dockerfile`, `docker-compose.yml` | Self-hosting. |

## Key flows

### Translating a page

1. The reader extracts the page text (or a JPEG for scanned pages) with PDF.js and posts it to `/api/translate` with the target language.
2. With plans on, the route checks the reader's monthly pages first (`src/lib/billing.ts`).
3. Gemini Flash-Lite writes a draft, streamed back as a preview.
4. Gemini Flash reviews it and lists problems; Flash-Lite rewrites the draft with those fixes.
5. The result is saved in MongoDB and in the browser's IndexedDB, keyed by book hash and page, with its language.

### Uploading a book

1. The browser hashes the PDF (SHA-256) and asks `/api/books` for a signed upload URL. Storage limits are checked here.
2. The browser uploads straight to storage.
3. The server reads the file back, checks it is a PDF with the claimed hash, and marks the book uploaded.

### Talk

1. `/api/voice/token` picks the ElevenLabs key (the server's, or the reader's own when allowed), syncs the agent's settings once per version, and returns a one-time token.
2. With plans on, it also reserves the Talk seconds left this month; the browser ends the call when they run out.
3. When the call ends, the browser reports it to `/api/voice/usage` and the server reads its real length from ElevenLabs.

## Languages

`src/lib/languages.ts` lists the reading languages (with prompt hints and script) and voice languages.
Roman Urdu keeps hand-tuned prompts; other languages share a generic prompt built from that list.
Adding a language is usually one entry there, plus a test.

## Plans

`src/lib/plans.ts` holds plan limits and the cost model; `src/lib/billing.ts` enforces them on the server.
`NEXT_PUBLIC_PARHO_BILLING=off` turns all of it off.
