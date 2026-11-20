import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // fallback '' so `prisma generate` works in CI where no .env exists
    url: process.env.DATABASE_URL ?? '',
  },
});