# scripts

Repo-level developer scripts used by the root package.json (start everything for local development, check dependencies).

## What is inside

| Name | What it is |
|---|---|
| `check-readmes.mjs` | Fails when a folder that people navigate into has no README.md. |
| `ci-plan.py` | Decides what one CI run checks: compares with the branch's last green run, runs only the parts whose files changed, and only the related tests unless a change affects everything. |
| `ensure-deps.mjs` | Script / config: ensure deps. |
| `preflight-dev.mjs` | Script / config: preflight dev. |


_Keep this file current when you add, move or remove files here._
