# proxy

The HTTPS proxy (Caddy): certificates and the three host names (site, API, media).

## What is inside

| Name | What it is |
|---|---|
| `Caddyfile` | The proxy configuration: HTTPS for the site, API and media hosts; the site and API hosts both go to the gateway (marked with `X-I2HUB-Site: web` or `api`, which the proxy sets and a client cannot); media links are checked with the API before a file is served. Platform-admin paths are refused for public clients. |

## Platform admin is private

The platform super admin's screen (`/platform` on the web host) and its API
(`/api/platform` on the API host) are refused with **403** for any client that
is not on a loopback or private-network address. This is a network control: the
URL is not renamed or hidden, and no new public firewall rule is opened. Caddy
sees the real client IP (confirmed from its logs on staging), so `remote_ip
private_ranges` cannot be spoofed by a public caller.

To use the admin screen, connect over SSH so the requests arrive from loopback:

```bash
ssh -N -o ExitOnForwardFailure=yes \
  -L 80:127.0.0.1:80 -L 443:127.0.0.1:443 \
  -i ~/.ssh/i2hub_hostinger root@189.72.159.167
```

Point `staging.i2hub.in` and `api-staging.i2hub.in` at `127.0.0.1` in your local
hosts file while the tunnel is open, then browse `https://staging.i2hub.in/platform`.
Binding local ports 80/443 needs local administrator rights. For a CLI check
without changing the hosts file, use curl's `--resolve` against a high local
port instead:

```bash
ssh -N -L 8443:127.0.0.1:443 -i ~/.ssh/i2hub_hostinger root@189.72.159.167
curl --resolve api-staging.i2hub.in:8443:127.0.0.1 \
  --cacert <your-ca> https://api-staging.i2hub.in:8443/api/platform/organisations
```

Verify the public side after deploying: both URLs must answer **403** from a
normal internet connection, and **200** through the tunnel.

_Keep this file current when you add, move or remove files here._
