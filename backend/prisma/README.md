# prisma

The PostgreSQL schema (Prisma) and every migration that has been applied to it.

## What is inside

| Name | What it is |
|---|---|
| `migrations/` | Every applied database migration, oldest first. Never edit an applied one. |
| `scale-seed.sql` | SQL. |
| `schema.prisma` | The PostgreSQL schema: every table, column, index and relation. A change here needs a new migration. |
| `seed.sql` | SQL. |


_Keep this file current when you add, move or remove files here._
