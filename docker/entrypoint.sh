#!/bin/sh
# Applies the database schema (collections and indexes), then starts the Next.js server.
# Set SKIP_DB_PUSH=true to skip the schema step, for example when you manage the schema yourself.
set -e

if [ -z "$DATABASE_URL" ]; then
  echo "parho: DATABASE_URL is not set. See docs/configuration.md." >&2
  exit 1
fi

if [ "$SKIP_DB_PUSH" != "true" ]; then
  echo "parho: applying the database schema..."
  prisma db push --skip-generate --schema ./prisma/schema.prisma
fi

echo "parho: starting on port ${PORT:-3000}"
exec node server.js
