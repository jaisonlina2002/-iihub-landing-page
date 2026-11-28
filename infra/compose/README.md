# compose

Docker Compose files that run on servers: the Hostinger staging stack and the example of its settings file. The local development stack is docker-compose.yml at the repo root, so docker compose up works from there.

## What is inside

| Name | What it is |
|---|---|
| `docker-compose.hostinger.yml` | Staging stack for the Hostinger VPS (folder /srv/i2hub/config/staging). |
| `staging.env.example` | Copy to ~/i2hub-staging/.env ON THE VM and fill in. |

## Search

Search is PostgreSQL-backed (pg_trgm/tsvector). No external search engine or search-private network is required.

The container's healthcheck does not authenticate — it only proves the node
answers over TLS, because a credential on a command line is read as a leaked
password by the secret scan. A wrong `OPENSEARCH_PASSWORD` therefore shows up as
indexer failures and an open circuit (search falls back to PostgreSQL), not as
an unhealthy container.

Locally the same service sits behind the `search` profile and is off by
default:

```bash
docker compose --profile search up -d opensearch
# then set OPENSEARCH_URL, OPENSEARCH_USERNAME and OPENSEARCH_PASSWORD in .env
```

_Keep this file current when you add, move or remove files here._

