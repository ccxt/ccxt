# CCXT Fumadocs — containerized Next.js server (standalone output).
# Build: docker build -t ccxt-fumadocs docs/website
# Run:   docker run -d --restart=always -p 127.0.0.1:3005:3005 --name ccxt-docs ccxt-fumadocs

FROM node:24-slim AS builder
WORKDIR /app
COPY . .
RUN npm ci
# Root build (no NEXT_BASE_PATH): served at / behind nginx. Absolute site URL for
# sitemap/canonical/robots. To stage under a subpath instead, set NEXT_BASE_PATH=/v2.
# NEXT_PUBLIC_AI_ENABLED shows the "Ask AI" button; the OPENROUTER_API_KEY is provided
# at RUNTIME (docker run -e ...), never baked into the image.
# Stable Server Actions encryption key (consistent across builds) so a client served by an
# earlier deploy doesn't hit "Failed to find Server Action" after a redeploy. Passed as a
# build-arg from the NEXT_SERVER_ACTIONS_ENCRYPTION_KEY secret; needed at build AND runtime.
ARG NEXT_SERVER_ACTIONS_ENCRYPTION_KEY
ENV NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=$NEXT_SERVER_ACTIONS_ENCRYPTION_KEY
# PostHog web and product analytics (src/lib/analytics.ts). NEXT_PUBLIC_* values are inlined
# into the client bundle at build time. An empty token builds the site with analytics off.
# The project token is public by design (it only allows sending events).
ARG NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN=""
ARG NEXT_PUBLIC_POSTHOG_HOST="https://eu.i.posthog.com"
ENV NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN=$NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN \
    NEXT_PUBLIC_POSTHOG_HOST=$NEXT_PUBLIC_POSTHOG_HOST
ENV NEXT_PUBLIC_SITE_URL=https://docs.ccxt.com \
    NEXT_PUBLIC_AI_ENABLED=true \
    NODE_OPTIONS=--max-old-space-size=4096
# `npm run build` first runs the prebuild step (scripts/fetch-changelog-snapshot.mjs): it bakes the
# exchange-changelogs feed into src/data/changelog-snapshot/ as the page's last-good fallback, and
# never fails the build (the dir is created empty when the download failed, so the COPY below works).
# Then drop the copy of public/ that output tracing puts into the standalone bundle (a dynamic
# readFile path makes Turbopack trace the whole project). The runner stage copies public/
# on its own below, so keeping both would ship every pre-rendered OG card (public/og) twice.
RUN npm run build && rm -rf .next/standalone/public && mkdir -p src/data/changelog-snapshot

FROM node:24-slim AS runner
WORKDIR /app
# same key at runtime — server.js decrypts incoming Server Action payloads with it
ARG NEXT_SERVER_ACTIONS_ENCRYPTION_KEY
# The same PostHog token and host at runtime for the server-side client
# (src/lib/posthog-server.ts: exceptions, logs, Ask-AI generations); empty = off.
ARG NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN=""
ARG NEXT_PUBLIC_POSTHOG_HOST="https://eu.i.posthog.com"
ENV NODE_ENV=production \
    PORT=3005 \
    HOSTNAME=0.0.0.0 \
    NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=$NEXT_SERVER_ACTIONS_ENCRYPTION_KEY \
    NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN=$NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN \
    NEXT_PUBLIC_POSTHOG_HOST=$NEXT_PUBLIC_POSTHOG_HOST
# standalone bundle (flat, thanks to outputFileTracingRoot) + static assets
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
# public/ holds the CCXT logo assets used by the homepage hero, plus the OG cards that
# `npm run build` renders into public/og (served as static files, with Content-Length)
COPY --from=builder /app/public ./public
# build-time changelog snapshot, read with fs at runtime (not traced into standalone)
COPY --from=builder /app/src/data/changelog-snapshot ./src/data/changelog-snapshot
EXPOSE 3005
CMD ["node", "server.js"]
