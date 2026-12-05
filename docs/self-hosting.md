# Self-hosting Parho

Parho runs anywhere Docker runs. `docker compose` starts three services:

| Service | What it is | Port |
| --- | --- | --- |
| `app` | Parho (Next.js) | 3000 |
| `mongo` | MongoDB 8 as a one-node replica set (Prisma needs a replica set) | internal |
| `minio` | S3-compatible storage for PDFs, plus its web console | 9000, 9001 |

The Docker image is built for private copies: there are no plans or monthly limits, and everyone uses the server's API keys.

## 1. Get the keys

- **Gemini (required):** create a key at <https://aistudio.google.com/apikey>. It powers translation, Explain and Ask AI.
- **ElevenLabs (optional, for Talk):** an API key from <https://elevenlabs.io/app/settings/api-keys>. Parho creates its reading agent in that account the first time someone uses Talk. To use an agent you already have, also set `PARHO_ELEVENLABS_AGENT_ID`.

## 2. Configure

```bash
cp .env.docker.example .env
```

Fill in at least:

```env
BETTER_AUTH_SECRET=   # openssl rand -base64 32
KEYS_SECRET=          # openssl rand -base64 32
PARHO_GEMINI_API_KEY=
```

Change `MINIO_ROOT_PASSWORD` too. Every setting is described in [configuration.md](configuration.md).

## 3. Start

```bash
docker compose up -d
docker compose logs -f app     # optional: watch it start
```

Open <http://localhost:3000> and create an account with email and password.
To make yourself an admin, put your email in `ADMIN_EMAILS` and run `docker compose up -d` again.

On every start the app applies the database schema (`prisma db push`), so upgrades need no manual migration.

## Use a published image

Instead of building the image on your machine, point Compose at a published one:

```env
PARHO_IMAGE=ghcr.io/asifthedev/parho:latest
```

```bash
docker compose pull app
docker compose up -d --no-build
```

## Run on a server

1. Point a domain at the server, for example `read.example.com` for the app and `files.example.com` for MinIO.
2. Put a reverse proxy with HTTPS in front (Caddy, Traefik or nginx): `read.example.com` → port 3000, `files.example.com` → port 9000.
3. In `.env` set:

   ```env
   BETTER_AUTH_URL=https://read.example.com
   S3_PUBLIC_ENDPOINT=https://files.example.com
   ```

4. Keep port 9001 (MinIO console) closed to the internet, or protect it.

The browser uploads and downloads PDFs from `S3_PUBLIC_ENDPOINT` directly, so it must be reachable from your readers' browsers.

### Google sign-in

Create an OAuth client (type "Web application") in the Google Cloud Console with the redirect URI
`<BETTER_AUTH_URL>/api/auth/callback/google`, then set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
To offer only Google, set `AUTH_EMAIL_PASSWORD=false`.

## Use Docker only for the database and storage

For `npm run dev`, start just MongoDB and MinIO:

```bash
docker compose up -d mongo minio minio-init
```

and put this in `.env.local`:

```env
DATABASE_URL=mongodb://localhost:27017/parho?replicaSet=rs0&directConnection=true
S3_ENDPOINT=http://localhost:9000
S3_FORCE_PATH_STYLE=true
S3_REGION=us-east-1
S3_BUCKET=parho
S3_ACCESS_KEY_ID=parho
S3_SECRET_ACCESS_KEY=<MINIO_ROOT_PASSWORD from .env>
```

MongoDB is not published on the host by default. Add `ports: ["27017:27017"]` to the `mongo` service in a
`docker-compose.override.yml` for this.

## Back up and update

- Data lives in the `mongo-data` and `minio-data` volumes. Back them up with `docker run --rm -v parho_mongo-data:/data -v "$PWD":/backup alpine tar czf /backup/mongo.tgz /data` (and the same for `minio-data`).
- Update: `git pull && docker compose up -d --build` (or `docker compose pull app && docker compose up -d` with a published image).

## Build options

`NEXT_PUBLIC_*` values are baked in when the image is built. Pass them as build arguments to change them:

```bash
docker build \
  --build-arg NEXT_PUBLIC_PARHO_BILLING=on \
  --build-arg NEXT_PUBLIC_DEVELOPER_CONTACT="+92 300 1234567" \
  -t parho .
```

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `Set BETTER_AUTH_SECRET in .env` | Copy `.env.docker.example` to `.env` and fill in the required values. |
| Upload stuck or "Failed to fetch" | The browser can't reach `S3_PUBLIC_ENDPOINT`. Check the port or domain. |
| Translation says it isn't set up | `PARHO_GEMINI_API_KEY` is empty. |
| Talk doesn't start | Set `PARHO_ELEVENLABS_API_KEY`, and check that the ElevenLabs account has credits. |
| App restarts with a Prisma error | MongoDB isn't a replica set yet; wait for `mongo` to be healthy (`docker compose ps`). |
