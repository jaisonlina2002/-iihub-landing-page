#!/usr/bin/env python3
"""Decides what one CI run checks (step "Decide what runs" in .github/workflows/ci.yml).

The rule, per branch:
  - Compare with the LAST GREEN CI run of this branch, not with the previous
    push (a new branch: the last green run of development it grew from). Green last time: only what changed since then is checked. Red last
    time: everything since the last green run is checked again, so the broken
    part is re-tested on every run until it passes.
  - Each part (backend, frontend, gateway) runs only when its files changed.
  - Tests: only the ones related to the changed files (jest --findRelatedTests)
    plus the audit tests, unless a change affects everything (dependencies,
    test set-up, database schema, sign-in code for the coverage gate, the CI
    itself), or there is no green run to compare with, or the run was started
    by hand with "full". Then the full suite runs.
  - The exact same code already passed CI: nothing runs.

Writes to $GITHUB_OUTPUT: backend=none|related|full, frontend=none|related|full,
gateway=true|false. Writes the changed source files (paths inside backend/ and
frontend/web/, as the tests see them) to $RUNNER_TEMP/ci-backend-files.txt and ci-frontend-files.txt.
Standard library only.
"""
import fnmatch
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ci_paths import NO_CODE as IGNORED  # noqa: E402  (files that never start CI)

ENV = os.environ
REPO = ENV['REPO']
EVENT = ENV['EVENT']
SHA = ENV['SHA']
BRANCH = ENV.get('HEAD_REF') or ENV.get('REF_NAME', '')
PR_BASE = ENV.get('PR_BASE', '')
FORCE_FULL = ENV.get('FULL', '').lower() == 'true'
TEMP = ENV.get('RUNNER_TEMP', '/tmp')
MAX_RELATED_FILES = 150

# Files that change what every test sees: their part runs in full.
BACKEND_FULL = [
    'backend/package.json', 'backend/package-lock.json', 'backend/jest.config.ts', 'backend/tsconfig*.json',
    'backend/prisma.config.ts', 'backend/nest-cli.json', 'backend/test/support/*', 'backend/libs/database/*',
    'database/postgres/*',
    # Sign-in and one-time codes: the 90% coverage gate needs the full suite.
    'backend/apps/identity-service/auth/*', 'backend/apps/identity-service/otp/*',
]
FRONTEND_FULL = [
    'frontend/web/package.json', 'frontend/web/package-lock.json', 'frontend/web/jest.config.*', 'frontend/web/jest.setup.*',
    'frontend/web/tsconfig.json', 'frontend/web/next.config.*', 'frontend/web/tailwind.config.*', 'frontend/web/postcss.config.*',
    'frontend/web/Dockerfile',
]
EVERYTHING_FULL = ['.github/workflows/ci.yml', 'scripts/ci-plan.py', 'docker-compose.yml', 'package.json', 'package-lock.json', '.nvmrc']
# CI's own helpers: the run checks them (README check, summary) but no tests run.
CI_ONLY = ['scripts/ci-report.py', 'scripts/ci-step.sh', 'scripts/check-readmes.mjs', 'scripts/ci_paths.py']
# Read by the backend's start-up check (prestart:dev): a backend change, no extra tests.
BACKEND_RELATED = ['scripts/preflight-dev.mjs', 'scripts/ensure-deps.mjs', '.env.example']
# Audit tests read the code base and add no coverage, so editing one under
# auth/ does not need the full suite for the coverage gate.
AUDIT_SPEC = '*audit*.spec.ts'
# Never checked by any part: the shared ignore list plus config files that only
# the always-on steps (README check, secret scan) read.
NO_CODE = IGNORED + ['database/*', '.github/*.md', '.gitleaks.toml']


def matches(path, patterns):
    return any(fnmatch.fnmatch(path, p) for p in patterns)


def api(path):
    req = urllib.request.Request(
        f'https://api.github.com/repos/{REPO}/{path}',
        headers={'Authorization': f"Bearer {ENV['GH_TOKEN']}", 'Accept': 'application/vnd.github+json'},
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def write_plan(backend, frontend, gateway, why, backend_files=(), frontend_files=(), changed=None):
    """changed: every changed file that still exists (for the secret scan); None = scan everything."""
    with open(ENV['GITHUB_OUTPUT'], 'a') as out:
        out.write(f'backend={backend}\nfrontend={frontend}\ngateway={str(gateway).lower()}\n')
    lists = (('backend', backend_files), ('frontend', frontend_files),
             ('changed', ['ALL'] if changed is None else changed))
    for name, files in lists:
        with open(os.path.join(TEMP, f'ci-{name}-files.txt'), 'w') as f:
            f.write('\n'.join(files) + ('\n' if files else ''))
    print(f'PLAN backend={backend} frontend={frontend} gateway={str(gateway).lower()} - {why}')
    # What was decided and why, for the run summary (scripts/ci-report.py).
    if TEMP:
        with open(os.path.join(TEMP, 'ci-plan.json'), 'w') as out:
            json.dump({
                'backend': backend, 'frontend': frontend, 'gateway': bool(gateway), 'why': why,
                'backend_files': len(backend_files), 'frontend_files': len(frontend_files),
                'scanned': None if changed is None else len(changed),
            }, out)
    sys.exit(0)


def passed_runs(branch=None):
    q = 'actions/workflows/ci.yml/runs?status=success&per_page=30'
    if branch:
        q += f'&branch={urllib.request.quote(branch, safe="")}'
    try:
        return list(dict.fromkeys(r['head_sha'] for r in api(q)['workflow_runs']))
    except (urllib.error.URLError, KeyError, ValueError):
        return []


def changed_since(base):
    """Files changed from base to SHA, or None when base is not an ancestor or the list is too long."""
    files, page = [], 1
    while True:
        try:
            cmp = api(f'compare/{base}...{SHA}?per_page=100&page={page}')
        except (urllib.error.URLError, ValueError):
            return None
        if page == 1 and cmp.get('status') not in ('ahead', 'identical'):
            return None  # not an ancestor (rewritten history): cannot trust it
        batch = [(f['filename'], f.get('status', ''), f.get('previous_filename')) for f in cmp.get('files', [])]
        files += batch
        if len(batch) < 100 or len(files) >= 3000:
            return files if len(files) < 3000 else None
        page += 1


# 0. Started by hand with "full": everything.
if FORCE_FULL:
    write_plan('full', 'full', True, 'started by hand with full=true')

# 1. The exact same code already passed CI (a merge that changed nothing, or the
#    commit was already tested on another branch). Pushes and hand starts only.
if EVENT != 'pull_request':
    tree = subprocess.run(['git', 'rev-parse', 'HEAD^{tree}'], capture_output=True, text=True).stdout.strip()
    for s in passed_runs():
        if s == SHA:
            write_plan('none', 'none', False, f'commit {SHA[:12]} already passed CI', changed=[])
        try:
            if api(f'git/commits/{s}')['tree']['sha'] == tree:
                write_plan('none', 'none', False, f'identical code (commit {s[:12]}) already passed CI', changed=[])
        except (urllib.error.URLError, KeyError, ValueError):
            pass

# 2. The base: this branch's last green run that is an ancestor of this commit.
#    A new branch has none yet: then the last green run of development (or
#    main) that this branch grew from, so its first push is not a full run.
def first_green_ancestor(branch):
    for s in passed_runs(branch)[:15]:
        if s == SHA:
            continue
        found = changed_since(s)
        if found is not None:
            return s, found
    return None, None


base, files, base_of = None, None, BRANCH
for candidate in dict.fromkeys([BRANCH, 'development', 'main']):
    if not candidate:
        continue
    base, files = first_green_ancestor(candidate)
    if base:
        base_of = candidate
        break
if base is None and EVENT == 'pull_request' and PR_BASE:
    base, files, base_of = PR_BASE, changed_since(PR_BASE), 'the pull request base'
if base is None or files is None:
    write_plan('full', 'full', True, f'no green run of {BRANCH or "this branch"} or development to compare with: full CI')

print(f'Compared with {base[:12]} (last green run of {base_of}); {len(files)} file(s) changed:')
paths = set()
for name, status, previous in files:
    print(f'  {status:9} {name}')
    paths.add(name)
    if previous:
        paths.add(previous)

# 3. Which parts, and how much of each.
backend = frontend = 'none'
gateway = False
backend_src, frontend_src = [], []
for f in sorted(paths):
    if f.endswith('.md'):
        continue  # READMEs and notes, wherever they are
    if matches(f, CI_ONLY):
        continue  # the always-on steps check these
    if matches(f, BACKEND_RELATED):
        backend = max(backend, 'related', key=('none', 'related', 'full').index)
        continue
    if matches(f, EVERYTHING_FULL):
        backend = frontend = 'full'
        gateway = True
    elif f.startswith(('backend/', 'services/identity-access/')) or f.startswith('database/postgres/'):
        needs_full = matches(f, BACKEND_FULL) and not fnmatch.fnmatch(f, AUDIT_SPEC)
        backend = 'full' if needs_full or f.startswith('services/') else max(backend, 'related', key=('none', 'related', 'full').index)
        if f.startswith('backend/') and f.endswith('.ts'):
            backend_src.append(f[len('backend/'):])
    elif f.startswith('frontend/mobile/'):
        pass  # the phone app (later) gets its own checks when it has code
    elif f.startswith(('frontend/', 'apps/web/')):
        # The website's checks also cover frontend/shared (code for web and mobile).
        frontend = 'full' if matches(f, FRONTEND_FULL) or f.startswith('apps/') else max(frontend, 'related', key=('none', 'related', 'full').index)
        if f.endswith(('.ts', '.tsx')):
            if f.startswith('frontend/web/'):
                frontend_src.append(f[len('frontend/web/'):])
            elif f.startswith('frontend/shared/'):
                frontend_src.append('../shared/' + f[len('frontend/shared/'):])
    elif f.startswith('infra/gateway/'):
        gateway = True
    elif matches(f, NO_CODE):
        pass
    else:  # anything unknown: be safe
        backend = frontend = 'full'

# Too many files to pick tests one by one: the full suite is as fast.
if backend == 'related' and len(backend_src) > MAX_RELATED_FILES:
    backend = 'full'
if frontend == 'related' and len(frontend_src) > MAX_RELATED_FILES:
    frontend = 'full'

# Only files that still exist can lead to tests; a deleted one is caught by tsc.
exists = lambda root, p: os.path.exists(os.path.join(root, p))
write_plan(
    backend, frontend, gateway, f'changes since the last green run of {base_of} ({base[:12]})',
    [p for p in backend_src if exists('backend', p)],
    [p for p in frontend_src if exists('frontend/web', p)],
    sorted(p for p in paths if os.path.isfile(p)),
)
