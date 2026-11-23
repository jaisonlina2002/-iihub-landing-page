import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  // The schema and migrations live in database/postgres/baseline (next to
  // backend/ in the repo, /database next to /app in the image).
  schema: '../database/postgres/baseline/schema.prisma',
  migrations: {
    path: '../database/postgres/baseline/migrations',
  },
  datasource: {
    // fallback '' so `prisma generate` works in CI where no .env exists
    url: process.env.DATABASE_URL ?? '',
  },
});