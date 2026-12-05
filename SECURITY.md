# Security policy

## Reporting a vulnerability

Please **do not** open a public issue for security problems.

Report it privately with GitHub's [private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)
("Security" tab → "Report a vulnerability"). Include:

- what an attacker can do,
- the steps or a request that shows it,
- the version or commit you tested.

We aim to reply within 7 days and to fix confirmed problems as fast as we can. We will credit you in the release notes unless you prefer otherwise.

## Supported versions

Only the latest release on the `main` branch gets security fixes.

## Scope

In scope: this repository's code, the Docker image and the default Docker Compose setup.
Out of scope: problems in Gemini, ElevenLabs, MongoDB, MinIO or other third-party services, and self-hosted copies with changed security settings.

## For self-hosters

- Use long random values for `BETTER_AUTH_SECRET`, `KEYS_SECRET` and `MINIO_ROOT_PASSWORD`.
- Serve the app and storage over HTTPS.
- Don't expose MongoDB or the MinIO console (port 9001) to the internet.
- Keep `ADMIN_ALLOW_UNVERIFIED` off on copies that strangers can sign up to.
