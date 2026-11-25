"""Files CI never checks: docs, notes and server files no CI step tests.

A push that changes only these does not start CI at all: the same list is
`paths-ignore` in .github/workflows/ci.yml (keep both in step; CI's first step
compares them). The deploy gate (scripts/deploy-gate.py) accepts a commit
whose only changes since a green commit are these files.

Patterns are fnmatch patterns: `*` also matches `/`.
"""
import fnmatch

NO_CODE = [
    'docs/*', '*.md', '.claude/*', 'LICENSE', '.gitignore', '.editorconfig',
    'infra/server/*', 'infra/compose/*', 'infra/proxy/*',
    'database/mongodb/*', 'database/redis/*', 'database/search/*', 'database/ops/*', 'database/ownership.md',
    '.github/workflows/deploy.yml', '.trivyignore', '.gitattributes',
    # Workflows and scripts CI never runs: deploy, staging smoke, runner restore,
    # the temporary GCP runner, benchmarks and one-off SQL (25 Nov 2026).
    '.github/workflows/playwright-smoke.yml', '.github/workflows/restore-hostinger-runner.yml',
    'infra/gcp-ci/*', 'frontend/web/smoke/*', 'frontend/web/playwright.config.ts',
    'scripts/deploy-gate.py', 'scripts/deploy-report.py', 'scripts/smoke-report.py',
    'scripts/search-benchmark*', 'scripts/grant-credits.sql',
]

# The same list in GitHub's glob syntax, as written under paths-ignore in ci.yml.
PATHS_IGNORE = [
    'docs/**', '**/*.md', '.claude/**', 'LICENSE', '.gitignore', '.editorconfig',
    'infra/server/**', 'infra/compose/**', 'infra/proxy/**',
    'database/mongodb/**', 'database/redis/**', 'database/search/**', 'database/ops/**', 'database/ownership.md',
    '.github/workflows/deploy.yml', '.trivyignore', '.gitattributes',
    '.github/workflows/playwright-smoke.yml', '.github/workflows/restore-hostinger-runner.yml',
    'infra/gcp-ci/**', 'frontend/web/smoke/**', 'frontend/web/playwright.config.ts',
    'scripts/deploy-gate.py', 'scripts/deploy-report.py', 'scripts/smoke-report.py',
    'scripts/search-benchmark*', 'scripts/grant-credits.sql',
]


def is_no_code(path):
    return any(fnmatch.fnmatch(path, p) for p in NO_CODE)
