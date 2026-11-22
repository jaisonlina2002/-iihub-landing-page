# Build context: frontend/ (this app in web/, code shared with mobile in shared/).
# syntax=docker/dockerfile:1

# ---- dev --------------------------------------------------------------
# Local `docker compose up`. Bind-mounts source and runs `npm run dev`.
FROM node:24-alpine AS dev

WORKDIR /app/web

COPY web/package*.json ./
RUN npm ci --no-audit --no-fund

COPY web/ ./
COPY shared/ ../shared/

EXPOSE 3000

CMD ["npm", "run", "dev"]


# ---- builder ----------------------------------------------------------
# Compiles the Next.js app. Standalone output keeps the runtime image small.
FROM node:24-alpine AS builder

WORKDIR /app/web

# NEXT_PUBLIC_* values are inlined into the client bundle AT BUILD TIME.
# Passing them as build args means no secret is baked into the image and the
# staging URL reaches the browser correctly.
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
# Test mailbox domains the sign-up form lets through (staging only; empty here
# means none). NEXT_PUBLIC_APP_ENV=production switches them off regardless.
ARG NEXT_PUBLIC_TEST_EMAIL_DOMAINS=""
ENV NEXT_PUBLIC_TEST_EMAIL_DOMAINS=${NEXT_PUBLIC_TEST_EMAIL_DOMAINS}
ARG NEXT_PUBLIC_APP_ENV=""
ENV NEXT_PUBLIC_APP_ENV=${NEXT_PUBLIC_APP_ENV}
# Real credit check switch (client-side). Off = mock/dev behaviour only.
ARG NEXT_PUBLIC_USE_REAL_CREDIT_CHECK=""
ENV NEXT_PUBLIC_USE_REAL_CREDIT_CHECK=${NEXT_PUBLIC_USE_REAL_CREDIT_CHECK}
# Public site URL (canonical links, sitemap) and optional footer contact
# details. Empty means "not configured" and the page leaves them out.
ARG NEXT_PUBLIC_SITE_URL=""
ENV NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL}
ARG NEXT_PUBLIC_CONTACT_EMAIL=""
ENV NEXT_PUBLIC_CONTACT_EMAIL=${NEXT_PUBLIC_CONTACT_EMAIL}
ARG NEXT_PUBLIC_CONTACT_PHONE=""
ENV NEXT_PUBLIC_CONTACT_PHONE=${NEXT_PUBLIC_CONTACT_PHONE}
ENV NEXT_TELEMETRY_DISABLED=1

COPY web/package*.json ./
RUN npm ci --no-audit --no-fund

COPY web/ ./
COPY shared/ ../shared/

RUN npm run build


# ---- production -------------------------------------------------------
# Only .next/standalone + public/ + .next/static. Runs as an unprivileged user.
FROM node:24-alpine AS production

WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# next.config.mjs sets `output: 'standalone'`, so server.js is self-contained
# except for the two directories copied below.
COPY --from=builder --chown=node:node /app/web/.next/standalone ./
COPY --from=builder --chown=node:node /app/web/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/web/public ./public

# The running image needs only node. npm, npx, yarn and corepack (and the
# copies of undici and brace-expansion bundled inside npm, which Trivy flags)
# are removed: fewer tools for anyone who gets in, nothing to patch twice.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-*       /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg

# Alpine's node image ships a `node` user (uid 1000). Never run as root.
USER node

EXPOSE 3000

# Health endpoint used by compose and by deploy.yml's post-deploy check.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/ || exit 1

CMD ["node", "server.js"]