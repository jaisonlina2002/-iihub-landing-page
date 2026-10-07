FROM node:20-alpine AS base

WORKDIR /app

COPY package*.json prisma.config.ts ./
COPY prisma ./prisma

RUN npm ci


FROM base AS development

COPY . .

EXPOSE 4000

CMD ["npm", "run", "start:dev"]


FROM base AS builder

COPY . .

RUN npm run build


FROM node:20-alpine AS production

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4000

COPY package*.json prisma.config.ts ./

COPY prisma ./prisma

RUN npm ci --omit=dev --ignore-scripts

COPY --from=builder /app/dist ./dist

EXPOSE 4000

CMD ["npm", "run", "start:prod:migrated"]
