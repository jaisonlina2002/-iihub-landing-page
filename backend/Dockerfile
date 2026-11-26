# Build from the REPO ROOT (docker build -f backend/Dockerfile .): the image
# needs backend/ and the database schema in database/postgres/. Inside the image
# the backend is /app and the schema /database/postgres, the same neighbours as
# in the repo. /backend points at /app, so the path Prisma generates its client
# to (relative to the schema) works in both places.
FROM node:24-alpine AS base

WORKDIR /app
RUN ln -s /app /backend

COPY backend/package*.json backend/prisma.config.ts ./
COPY database/postgres /database/postgres

RUN npm ci


FROM base AS development

COPY backend/ .

EXPOSE 4000

CMD ["npm", "run", "start:dev"]


FROM base AS builder

COPY backend/ .

RUN npm run build


FROM node:24-alpine AS production

WORKDIR /app
RUN ln -s /app /backend

ENV NODE_ENV=production
ENV PORT=4000

COPY backend/package*.json backend/prisma.config.ts ./

COPY database/postgres /database/postgres

RUN npm ci --omit=dev --ignore-scripts --include=optional

# --ignore-scripts skips the step that downloads Prisma's engines, so they
# are fetched here, at build time, as root. The container runs as uid 10001
# and cannot (and must not) write into node_modules at runtime; without this,
# `prisma migrate deploy` in the deploy job fails with
# "Can't write to /app/node_modules/@prisma/engines". No telemetry or update
# checks at runtime either.
ENV CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1
RUN npx prisma version

# The running image needs only node. npm, npx, yarn and corepack (and the
# copies of undici and brace-expansion bundled inside npm, which Trivy flags)
# are removed: fewer tools for anyone who gets in, nothing to patch twice.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-*       /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg

COPY --from=builder /app/dist ./dist

# Cities for Active sessions: the DB-IP "IP to City Lite" database (CC BY 4.0),
# read offline by GeoLocationService - no address ever leaves the server. This
# month's file, else last month's (a new month's file can lag a day or two); if
# neither downloads the image still builds and the screen shows networks instead.
RUN mkdir -p /app/geoip && cd /app/geoip   && for month in "$(date +%Y-%m)" "$(date -d "@$(( $(date +%s) - 2678400 ))" +%Y-%m)"; do        wget -q -O city.mmdb.gz "https://download.db-ip.com/free/dbip-city-lite-${month}.mmdb.gz"          && gunzip -f city.mmdb.gz && mv city.mmdb dbip-city-lite.mmdb && break;        rm -f city.mmdb.gz city.mmdb;      done;   ls -la /app/geoip
ENV GEOIP_DB_PATH=/app/geoip/dbip-city-lite.mmdb

# Never root (docs/architecture/media/02-storage-infrastructure-cost.md §3.3):
# the API runs as i2hub-media (uid/gid 10001), the owner of /srv/media on the
# VM. A flaw in the API then cannot act as root on the host's media disk.
RUN addgroup -g 10001 -S i2hub-media && adduser -u 10001 -S -G i2hub-media -H -h /app i2hub-media
USER 10001:10001

EXPOSE 4000

# The app only. Migrations run once per deploy (i2hub-deploy:
# ./node_modules/.bin/prisma migrate deploy), never on container start.
CMD ["node", "dist/apps/platform/main"]
