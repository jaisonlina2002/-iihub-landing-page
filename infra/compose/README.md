# compose

Docker Compose files that run on servers: the Hostinger staging stack and the example of its settings file. The local development stack is docker-compose.yml at the repo root, so docker compose up works from there.

## What is inside

| Name | What it is |
|---|---|
| `docker-compose.hostinger.yml` | Staging stack for the Hostinger VPS (folder /srv/i2hub/config/staging). |
| `staging.env.example` | Copy to ~/i2hub-staging/.env ON THE VM and fill in. |

## Search

Search is PostgreSQL-backed (pg_trgm/tsvector). No external search engine or search-private network is required.

_Keep this file current when you add, move or remove files here._

