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
    'infra/server/*', 'infra/compose/*', 'infra/proxy/*', 'infra/k8s/*', 'infra/observability/*',
    'database/mongodb/*', 'database/redis/*', 'database/search/*', 'database/ops/*', 'database/ownership.md',
    'deploy/*', '.github/workflows/deploy.yml', '.trivyignore',
]

# The same list in GitHub's glob syntax, as written under paths-ignore in ci.yml.
PATHS_IGNORE = [
    'docs/**', '**/*.md', '.claude/**', 'LICENSE', '.gitignore', '.editorconfig',
    'infra/server/**', 'infra/compose/**', 'infra/proxy/**', 'infra/k8s/**', 'infra/observability/**',
    'database/mongodb/**', 'database/redis/**', 'database/search/**', 'database/ops/**', 'database/ownership.md',
    'deploy/**', '.github/workflows/deploy.yml', '.trivyignore',
]


def is_no_code(path):
    return any(fnmatch.fnmatch(path, p) for p in NO_CODE)
