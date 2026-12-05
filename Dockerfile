# syntax=docker/dockerfile:1

# Parho: a self-contained production image (Next.js standalone server + Prisma).
# Build:  docker build -t parho .
# Run:    see docker-compose.yml and docs/self-hosting.md

ARG NODE_VERSION=22

# ---------- base ----------
FROM node:${NODE_VERSION}-alpine AS base
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# ---------- dependencies ----------
FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund

# ---------- build ----------
FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# NEXT_PUBLIC_* values are fixed at build time. The defaults suit a self-hosted copy:
# no plans or limits, readers use the server's keys.
ARG NEXT_PUBLIC_PARHO_BILLING=off
ARG NEXT_PUBLIC_ALLOW_USER_KEYS=false
ARG NEXT_PUBLIC_DEVELOPER_CONTACT=
ARG NEXT_PUBLIC_GA_ID=
ENV NEXT_PUBLIC_PARHO_BILLING=$NEXT_PUBLIC_PARHO_BILLING \
    NEXT_PUBLIC_ALLOW_USER_KEYS=$NEXT_PUBLIC_ALLOW_USER_KEYS \
    NEXT_PUBLIC_DEVELOPER_CONTACT=$NEXT_PUBLIC_DEVELOPER_CONTACT \
    NEXT_PUBLIC_GA_ID=$NEXT_PUBLIC_GA_ID \
    NEXT_OUTPUT=standalone

RUN npx prisma generate && npx next build

# ---------- runtime ----------
FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# The Prisma CLI applies the database schema when the container starts.
RUN npm install -g prisma@6.19.3 --no-audit --no-fund \
 && addgroup -S -g 1001 parho \
 && adduser -S -u 1001 -G parho parho

COPY --from=build --chown=parho:parho /app/.next/standalone ./
COPY --from=build --chown=parho:parho /app/.next/static ./.next/static
COPY --from=build --chown=parho:parho /app/public ./public
COPY --from=build --chown=parho:parho /app/prisma ./prisma
COPY --chown=parho:parho docker/entrypoint.sh ./docker/entrypoint.sh
RUN chmod +x ./docker/entrypoint.sh

USER parho
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/status >/dev/null || exit 1

ENTRYPOINT ["./docker/entrypoint.sh"]
