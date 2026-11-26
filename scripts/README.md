# scripts

Repo-level developer scripts used by the root package.json (start everything for local development, check dependencies).

## What is inside

| Name | What it is |
|---|---|
| `check-readmes.mjs` | Fails when a folder that people navigate into has no README.md. |
| `ci-plan.py` | Decides what one CI run checks: compares with the branch's last green run, runs only the parts whose files changed, and only the related tests unless a change affects everything. |
| `ci-step.sh` | The shell of every CI step: runs it as GitHub's bash would and keeps its output for the report. |
| `ci-report.py` | The CI run summary: ✅/❌ per part (set-up, secret scan, backend, frontend, gateway) and, for each failed step, the lines that say why (failing tests, type errors, lint findings, vulnerable packages, leaked secrets). |
| `ci_paths.py` |  The files CI never checks (docs, notes, server files): a push changing only these starts no CI. Same list as `paths-ignore` in ci.yml. |
| `test_ci_plan.py` | Unit tests for the planner: fake changed-file lists -> expected plan (`python3 -m unittest discover -s scripts -p 'test_ci_*.py' -v`). CI runs this one file. |
| `deploy-report.py` | The deploy run summary: ✅/❌ per step, how to fix a failure, and every commit deployed since the last successful deploy (grouped as fixes, new, other), so anyone can see what changed. |
| `smoke-report.py` | The Playwright smoke run summary: ✅/❌ per check on live staging and the error lines of each failed check. |
| `deploy-gate.py` | Deploy only code that passed CI: CI green on the commit, on identical code, or on an earlier commit with only ignored files changed since. |
| `ensure-deps.mjs` | Script / config: ensure deps. |
| `preflight-dev.mjs` | Script / config: preflight dev. |
| `search-benchmark-seed.sql` | Seeds a separate benchmark DB (100k people, 1M posts, 10k orgs). Do not run on staging/production. |
| `search-benchmark.mjs` | HTTP search benchmark runner (p50/p95/p99, zero-result). Requires `BENCHMARK_BASE_URL`; refuses staging/production URLs. |


_Keep this file current when you add, move or remove files here._
