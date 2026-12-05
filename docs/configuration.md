# Configuration

Parho reads its settings from environment variables: `.env.local` for `npm run dev`, `.env` for Docker Compose,
or your host's settings (for example Vercel). Values starting with `NEXT_PUBLIC_` are fixed when the app is built.

## Required

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | MongoDB connection string. MongoDB must run as a replica set (Atlas does). The database name goes before `?`. |
| `BETTER_AUTH_SECRET` | Any long random string (`openssl rand -base64 32`). Signs sessions. |
| `BETTER_AUTH_URL` | The address readers open, e.g. `http://localhost:3000` or `https://read.example.com`. |
| `KEYS_SECRET` | Any long random string. Encrypts readers' own API keys. Never change it after readers saved keys. |
| `PARHO_GEMINI_API_KEY` | Google AI Studio key for translation, Explain and Ask AI. |

## PDF storage (S3-compatible)

| Variable | Description |
| --- | --- |
| `S3_ENDPOINT` | Storage address used by the server, e.g. `https://<account>.r2.cloudflarestorage.com` or `http://minio:9000`. |
| `S3_PUBLIC_ENDPOINT` | Address used by the browser, when it differs from `S3_ENDPOINT`. |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Storage credentials. |
| `S3_BUCKET` | Bucket for the PDFs. |
| `S3_REGION` | Region, default `auto` (R2). Use `us-east-1` for MinIO. |
| `S3_FORCE_PATH_STYLE` | `true` for MinIO and most self-hosted stores. |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | Cloudflare R2 shorthand, used when the `S3_*` values are empty. |

The bucket must allow the app's address in its CORS rules for `GET` and `PUT` (MinIO allows all origins by default).

## Sign-in

| Variable | Description |
| --- | --- |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth client. Google sign-in is offered when the id is set. Redirect URI: `<BETTER_AUTH_URL>/api/auth/callback/google`. |
| `AUTH_EMAIL_PASSWORD` | `true` offers email + password sign-in. |
| `ADMIN_EMAILS` | Comma separated emails that can open the admin dashboard. |
| `ADMIN_ALLOW_UNVERIFIED` | `true` lets email + password accounts be admins (their emails are not verified). Only for private copies. |

## AI services

| Variable | Description |
| --- | --- |
| `PARHO_GEMINI_MODEL` | Model for drafts and answers. Default `gemini-3.5-flash-lite`. |
| `PARHO_GEMINI_CRITIC_MODEL` | Model that reviews each translated page. Default `gemini-3.5-flash`. |
| `PARHO_ELEVENLABS_API_KEY` | ElevenLabs key for Talk. Empty = Talk is off. |
| `PARHO_ELEVENLABS_AGENT_ID` | Optional. An existing agent to use; otherwise Parho creates one and remembers its id. |

## Plans and limits

| Variable | Default | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_PARHO_BILLING` | `on` (`off` in the Docker image) | `off` removes plans and monthly limits and hides pricing. Plans are set in `src/lib/plans.ts`. |
| `NEXT_PUBLIC_ALLOW_USER_KEYS` | `false` | `true` lets readers add their own Gemini and ElevenLabs keys in Settings. Requests on their keys are not counted. |
| `STORAGE_USER_LIMIT_MB` | `100` | Library size per reader when plans are off. With plans on, each plan sets its own. |
| `STORAGE_SIGNUP_CLOSE_GB` | `9` | New sign-ups close when all libraries together reach this size. |
| `STORAGE_HARD_CAP_GB` | `9.5` | Uploads stop for everyone at this total size. |

With plans on, paid plans are switched on per reader by an admin (Admin → Users → Plan); payments are arranged outside the app.

## Optional

| Variable | Description |
| --- | --- |
| `NEXT_PUBLIC_DEVELOPER_CONTACT` | The owner's WhatsApp number with country code. Used for paid plan buttons, "Report it" links and the sign-ups-closed notice. Empty hides them. |
| `NEXT_PUBLIC_GA_ID` | Google Analytics 4 measurement id. Empty = no analytics. |
| `SKIP_DB_PUSH` | Docker only. `true` skips applying the schema on start. |
