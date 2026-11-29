# cache

The Redis client and the one list of key prefixes.

## What is inside

| Name | What it is |
|---|---|
| `redis.constants.ts` | Constants this module shares. Exports `REDIS_CLIENT` |
| `redis.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `redis.provider.ts` | Exports `redisProvider` and `watchRedisErrors` (logs connection errors; call it on every `duplicate()`) |


_Keep this file current when you add, move or remove files here._
