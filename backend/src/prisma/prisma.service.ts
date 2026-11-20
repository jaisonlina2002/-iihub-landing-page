import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '../generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    super({
      adapter: new PrismaPg({
        connectionString: process.env.DATABASE_URL,
        // Pool size. Jest runs several suites at once and every one of them
        // boots its own Nest app (so its own pool); at the default of 10 that
        // exhausted Postgres (max_connections = 100) and turned TC_AUTH_001
        // into an intermittent 500. test/support/test-db-env.ts lowers this
        // for tests only, so the running service keeps the full pool.
        max: Number(process.env.DB_POOL_SIZE ?? 10),
      }),
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
