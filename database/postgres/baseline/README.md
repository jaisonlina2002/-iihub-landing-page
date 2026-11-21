# baseline

The PostgreSQL schema (Prisma) and every migration applied to it so far, as one baseline for all services. Never edit an applied migration; add a new one.

## What is inside

| Name | What it is |
|---|---|
| `migrations/` | Every applied database migration, oldest first. Never edit an applied one. |
| `scale-seed.sql` | Large test data for load and EXPLAIN checks (not for staging). |
| `schema.prisma` | The PostgreSQL schema: every table, column, index and relation. A change here needs a new migration. |
| `seed.sql` | Small starter data for a new local database (npm run seed). |


_Keep this file current when you add, move or remove files here._
