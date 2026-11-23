# old-gcp-vm

Files for the old Google Cloud VM that staging ran on until 20 November 2026. Kept only until that VM is deleted; nothing uses them now.

## What is inside

| Name | What it is |
|---|---|
| `docker-compose.staging.yml` | Staging stack for the Google Cloud VM (folder ~/i2hub-staging on the VM). |
| `migrate-media-layout.sh` | One-time move of existing media into the organised layout under /srv/media/i2hub (images/, documents/, system/). |
| `setup-media-disk.sh` | One-time (and safe to re-run) setup of the staging media disk, /srv/media. |
| `setup-vm-access.sh` | Staging VM access control (RBAC). |


_Keep this file current when you add, move or remove files here._
