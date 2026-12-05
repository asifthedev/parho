<div align="center">

# Parho

**Finish the English books you start.**

Open any English PDF and read the page you are on in Roman Urdu, Urdu, Hindi or six more languages.
Click a word you don't know, ask about a paragraph, or just talk it through.

[Live app](https://parho-kappa.vercel.app) · [Self-host with Docker](docs/self-hosting.md) · [Configuration](docs/configuration.md) · [Contributing](CONTRIBUTING.md)

[![CI](https://github.com/asifthedev/parho/actions/workflows/ci.yml/badge.svg)](https://github.com/asifthedev/parho/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-6c5ce7.svg)](LICENSE)

</div>

## Features

- **Page-by-page translation.** Translate only the page you are reading, in a few seconds. A second model reviews each page and fixes stiff or wrong lines.
- **9 reading languages.** Roman Urdu, Urdu, Hindi, Arabic, Turkish, Indonesian, Spanish, French and Simple English. Urdu and Arabic read right to left.
- **Click a word.** Select a word or a line and get its meaning for this page, or an explanation in simple words.
- **Ask AI.** Ask for a summary, an example or what the author means. Answers come from the page you are on.
- **Talk.** A voice tutor (ElevenLabs) that explains the selection and answers out loud, in 8 languages.
- **Saved by page.** Every lookup, answer and voice call is saved with its page, synced across devices.
- **Scanned books.** Draw a box around any part of a scanned page to read, explain or translate it.
- **Plans (optional).** Monthly page and Talk limits with an upgrade prompt, or turn them off for a private copy.

## Quick start with Docker

You need [Docker](https://docs.docker.com/get-docker/) and a free [Gemini API key](https://aistudio.google.com/apikey).

```bash
git clone https://github.com/asifthedev/parho.git
cd parho
cp .env.docker.example .env      # then fill in BETTER_AUTH_SECRET, KEYS_SECRET and PARHO_GEMINI_API_KEY
docker compose up -d
```

Open <http://localhost:3000> and create an account. The first start builds the image, which takes a few minutes.
Docker Compose also starts MongoDB and MinIO (S3-compatible storage for the PDFs). See [docs/self-hosting.md](docs/self-hosting.md) for servers, HTTPS and a published image.

## Local development

Requirements: Node.js 20.9 or newer (22 recommended), a MongoDB replica set (for example MongoDB Atlas) and S3-compatible storage (Cloudflare R2, MinIO, AWS S3).

```bash
npm install
cp .env.example .env.local      # fill in the values, see docs/configuration.md
npm run db:push                 # create the collections and indexes
npm run dev
```

Open <http://localhost:3000>. A fast way to get the database and storage is to run only those from Docker Compose:
`docker compose up -d mongo minio minio-init`, then use the values from [docs/self-hosting.md](docs/self-hosting.md#use-docker-only-for-the-database-and-storage).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server on port 3000 |
| `npm run build` / `npm start` | Production build and server |
| `npm run check` | Lint, type-check and unit tests (what CI runs) |
| `npm test` | Unit tests (Vitest) |
| `npm run test:security` | Attacks a running dev server with a throwaway user: forged uploads, bad input, CSRF, headers |
| `npm run test:e2e` | Admin flow against a running dev server |
| `npm run db:push` | Applies `prisma/schema.prisma` to the database |

## How it works

| Part | Technology |
| --- | --- |
| App | Next.js 16 (App Router), React 19, Tailwind CSS 4, shadcn/ui |
| Sign-in | Better Auth: Google and/or email + password |
| Database | MongoDB through Prisma |
| PDF storage | Any S3-compatible store; the browser uploads and downloads with signed URLs |
| PDF rendering | PDF.js (react-pdf), cached on the device in IndexedDB (Dexie) |
| Translation and answers | Google Gemini (Flash-Lite drafts, Flash reviews) |
| Voice | ElevenLabs Conversational AI |

More in [docs/architecture.md](docs/architecture.md).

## Security

- Every API route needs a session; admin routes also need an email in `ADMIN_EMAILS`.
- Requests from other websites are rejected (Origin / `Sec-Fetch-Site` check) on top of SameSite cookies.
- Request bodies are validated with zod and size-limited; unknown errors return a generic message.
- Uploaded PDFs are read back on the server and must start with `%PDF-` and match the SHA-256 the browser claimed.
- Readers' own API keys (when enabled) are encrypted with AES-256-GCM and never sent back to the browser.

Found a vulnerability? Please read [SECURITY.md](SECURITY.md) and report it privately.

## Contributing

Issues and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md).

## License

[MIT](LICENSE)
