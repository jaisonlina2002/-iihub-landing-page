# compose

Docker Compose files that run on servers: the Hostinger staging stack and the example of its settings file. The local development stack is docker-compose.yml at the repo root, so docker compose up works from there.

## What is inside

| Name | What it is |
|---|---|
| `docker-compose.hostinger.yml` | Staging stack for the Hostinger VPS (folder /srv/i2hub/config/staging). |
| `staging.env.example` | Copy to ~/i2hub-staging/.env ON THE VM and fill in. |

## OpenSearch

Staging runs one OpenSearch node for the search read model. It is private on
`search-net`, publishes no port and has no gateway route; only `core` and
`async` join that network. Data is bind-mounted at
`/srv/i2hub/data/opensearch` on the database disk.

One-time host setup (root) is in `infra/server/README.md`: create the data
folder as uid 1000 and set `vm.max_map_count=262144`. Set `OPENSEARCH_PASSWORD`
in the staging `.env` before the first start; it is the cluster's initial admin
password. Staging uses the image's demo certificate, so
`OPENSEARCH_TLS_INSECURE=true`; production must use a real CA and leave it
false.

One node is for staging, not for availability: two nodes are not HA either, so
production needs three or a managed cluster. If the node stops, search falls
back to PostgreSQL.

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
