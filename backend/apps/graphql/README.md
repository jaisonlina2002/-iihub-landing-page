# GraphQL API (Read-Only Pilot)

Exposes `/api/graphql` on the `core` service alongside REST using NestJS code-first + Apollo Server (`@nestjs/platform-express`).

## Contents

| Item | Purpose |
|---|---|
| `graphql.module.ts` | Configures `/api/graphql`, depth limit (6), complexity plugin (150), and per-request DataLoaders |
| `graphql.integration.spec.ts` | Integration, privacy parity, depth limit, and DataLoader batching tests (2026-11-27) |
| `loaders/` | Per-request `DataLoader` instances (`userById`, `relationshipStatus`, `ndaState`) |
| `resolvers/` | Thin resolvers (`search`, `post`, `person`) delegating to existing services |
| `safety/` | Persisted-query enforcement middleware, depth/complexity limits, operation allow-list, and per-operation rate limiting |
| `types/` | Code-first `@ObjectType()` definitions |
