# Contributing to Parho

Thanks for helping! Bug reports, translations into new languages, docs and code are all welcome.

## Ground rules

- Be kind. This project follows the [Code of Conduct](CODE_OF_CONDUCT.md).
- For anything bigger than a small fix, open an issue first so we can agree on the approach.
- Security problems go through [SECURITY.md](SECURITY.md), not public issues.

## Set up

1. Fork and clone the repository.
2. Follow [Local development](README.md#local-development). The quickest way to get MongoDB and storage is
   `docker compose up -d mongo minio minio-init` (see [docs/self-hosting.md](docs/self-hosting.md#use-docker-only-for-the-database-and-storage)).
3. `npm run check` must pass before you open a pull request. It runs ESLint, the TypeScript check and the unit tests.

## Making changes

- Work on a branch, e.g. `fix/upload-progress` or `feat/bengali`.
- Keep pull requests focused: one change per pull request.
- Add or update unit tests in `tests/unit` for logic in `src/lib`.
- Update the docs when you add a setting, a script or a user-visible feature.
- Use [Conventional Commits](https://www.conventionalcommits.org/) for messages: `feat: add Bengali`, `fix: keep RTL in glossary`, `docs: explain MinIO CORS`.

## Code style

- TypeScript everywhere, strict mode. No `any` unless there is no other way, with a comment saying why.
- Comments explain *why*, in plain English, not what the next line does.
- Server-only code (database, API keys) stays out of files that the browser imports.
- Validate every request body with zod and keep size limits.
- UI text is short and direct. Keep the design calm: one accent color, hairline borders.

## Adding a language

1. Add an entry to `LANGUAGES` (and `VOICE_LANGUAGES` if ElevenLabs supports it) in `src/lib/languages.ts`.
2. Run a few real pages through it and check the result with a native speaker.
3. Add a case to `tests/unit/languages.test.ts`.

## Pull request checklist

- [ ] `npm run check` passes
- [ ] Tests added or updated
- [ ] Docs updated
- [ ] No secrets, personal data or `.env` files committed

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
