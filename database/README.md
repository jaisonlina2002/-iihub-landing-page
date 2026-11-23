# database

Everything about the data: the PostgreSQL schema and migrations, MongoDB and Redis notes, search indexes, hand-run SQL, and which service owns which table (ownership.md).

## What is inside

| Name | What it is |
|---|---|
| `mongodb/` | MongoDB: collections, indexes and retention. |
| `ops/` | SQL run by hand by an operator on a server (for example granting credits). |
| `postgres/` | PostgreSQL schema and migrations. |
| `redis/` | Redis: the key families each service uses (short-lived data only). |
| `search/` | Search indexes (derived from PostgreSQL); owned by search-service. |
| `ownership.md` | Which service owns each table and collection, and which other services still use it today. |


_Keep this file current when you add, move or remove files here._
