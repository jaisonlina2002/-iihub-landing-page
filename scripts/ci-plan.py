#!/usr/bin/env python3
"""Decides what one CI run checks (step "Decide what runs" in .github/workflows/ci.yml).

The rule, per branch:
  - Compare with the LAST GREEN CI run (of this branch, or the green run on any
    branch with the fewest changed files) â€” not with the previous push. Green
    last time: only what changed since then is checked. Red last time:
    everything since the last green run is checked again, until it passes.
  - Each part (backend, frontend, gateway) runs only when its files changed.
  - Tests: the ones related to the changed files, plus the audit tests, unless
    a change affects everything (dependencies, test set-up, database library,
    the Node version, or no green run) â€” then the full suite runs.
  - A migration/schema change alone gets a database check (apply every
    migration to an empty database, validate the schema, check for drift, tsc,
    related tests and the tests of the tables' owner services) instead of the
    full suite.
  - Sign-in/OTP code gets a coverage run limited to auth/ and otp/ tests, with
    the same 90% module gate; a spec file there does not force a full run.
  - CI's own workflow/planner: every step runs once on the smallest input
    (lint, type check, build, e2e and the audit tests), not the full suites.
  - The production container check: only when the image or the app's start-up
    wiring changes (Dockerfile, dependencies, apps/platform, schema) or a full run.
  - The exact same code already passed CI: nothing runs.
  - Started by hand with "full": everything.

Writes to $GITHUB_OUTPUT: backend=none|related|full, frontend=none|related|full,
gateway=true|false, coverage=true|false, dbcheck=true|false, container=true|false. Changed source
files are written to $RUNNER_TEMP/ci-{backend,frontend,changed}-files.txt.
Standard library only. Importable by scripts/test_ci_plan.py.
"""
import fnmatch
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ci_paths import NO_CODE as IGNORED  # noqa: E402  (files that never start CI)

ENV = os.environ
REPO = ENV.get('REPO', '')
GH_TOKEN = ENV.get('GH_TOKEN', '')
MAX_RELATED_FILES = 150
# Planner API budget: green runs checked for identical code, base candidates
# compared, and how many GitHub calls run at once.
MAX_TREE_CHECKS = 10
MAX_CANDIDATES = 12
PARALLEL_CALLS = 6

# Files that change what every test sees: their part runs in full.
BACKEND_FULL = [
    'backend/package.json', 'backend/package-lock.json', 'backend/jest.config.ts', 'backend/tsconfig*.json',
    'backend/prisma.config.ts', 'backend/nest-cli.json', 'backend/test/support/*', 'backend/libs/database/*',
    # database/postgres/* is handled by the database check below, not here.
]
FRONTEND_FULL = [
    'frontend/web/package.json', 'frontend/web/package-lock.json', 'frontend/web/jest.config.*', 'frontend/web/jest.setup.*',
    'frontend/web/tsconfig.json',
]
# Read only by the Next.js build, never by a test: lint, type check and build run, no tests.
FRONTEND_BUILD = [
    'frontend/web/next.config.*', 'frontend/web/tailwind.config.*', 'frontend/web/postcss.config.*', 'frontend/web/Dockerfile',
]
EVERYTHING_FULL = ['.nvmrc']
# CI's own pipeline: every backend and frontend step runs once on the smallest
# input (no changed files: lint, type check, migrations, audit tests, e2e,
# build) so a broken step shows, without the full suites. Use the manual
# "full" run when a change needs everything.
CI_PIPELINE = ['.github/workflows/ci.yml', 'scripts/ci-plan.py', 'scripts/ci-test-dbs.sh']
# Root files only local development reads (npm run dev, docker compose).
# check-gateway.sh takes the APISIX image from docker-compose.yml.
ROOT_DEV = ['package.json', 'package-lock.json']
GATEWAY_INPUTS = ['docker-compose.yml']
# What the production image and its start-up depend on: only these (or a full
# backend run) start the real container check, a ~40-90 s image build.
CONTAINER = [
    'backend/Dockerfile', '.dockerignore', 'backend/.dockerignore', 'backend/package.json', 'backend/package-lock.json',
    'backend/prisma.config.ts', 'backend/nest-cli.json', 'backend/tsconfig*.json', 'backend/apps/platform/*',
    'database/postgres/baseline/schema.prisma',
]
# CI's own helpers: the run checks them (README check, planner tests, summary) but no tests run.
CI_ONLY = ['scripts/ci-report.py', 'scripts/ci-step.sh', 'scripts/check-readmes.mjs', 'scripts/ci_paths.py', 'scripts/test_ci_plan.py']
# Read by the backend's start-up check (prestart:dev): a backend change, no extra tests.
BACKEND_RELATED = ['scripts/preflight-dev.mjs', 'scripts/ensure-deps.mjs', '.env.example']
AUTH_DIRS = ('backend/apps/identity-service/auth/', 'backend/apps/identity-service/otp/')
SPEC_ENDINGS = ('.spec.ts', '.test.ts')
# Never checked by any part: the shared ignore list plus config files that only
# the always-on steps (README check, secret scan) read.
NO_CODE = IGNORED + ['database/*', '.github/*.md', '.gitleaks.toml']
MIGRATIONS = 'database/postgres/baseline/migrations/'
SCHEMA = 'database/postgres/baseline/schema.prisma'
OWNERSHIP = 'database/ownership.md'
# Tables a migration touches: CREATE/ALTER/DROP TABLE "t", and the table after
# ON in CREATE INDEX ... ON "t" (the index name itself is not a table).
TABLE_SQL = re.compile(
    r'(?:(?:CREATE|ALTER|DROP)\s+TABLE\s+(?:IF\s+(?:NOT\s+)?EXISTS\s+)?(?:ONLY\s+)?'
    r'|CREATE\s+(?:UNIQUE\s+)?INDEX\b[^;]*?\bON\s+(?:ONLY\s+)?)"([^"]+)"', re.I)
OWNER_ROW = re.compile(r'^\|\s*`([^`]+)`\s*\|\s*`[^`]+`\s*\|\s*([^|]+?)\s*\|')


def matches(path, patterns):
    """fnmatch where * also matches / (the repo's convention)."""
    return any(fnmatch.fnmatch(path, p) for p in patterns)


def api(path):
    req = urllib.request.Request(
        f'https://api.github.com/repos/{REPO}/{path}',
        headers={'Authorization': f'Bearer {GH_TOKEN}', 'Accept': 'application/vnd.github+json'},
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def is_spec(path):
    return path.endswith(SPEC_ENDINGS)


def is_auth(path):
    return path.startswith(AUTH_DIRS)


def tables_from(files, root='.'):
    """Table names touched by the changed migration SQL. Empty = cannot know safely."""
    tables = set()
    for p in files:
        if not (p.startswith(MIGRATIONS) and p.endswith('.sql')):
            continue
        full = os.path.join(root, p)
        if not os.path.isfile(full):
            continue
        with open(full, encoding='utf-8', errors='replace') as f:
            tables.update(TABLE_SQL.findall(f.read()))
    return tables


def owner_map(root='.'):
    """table -> owner service, from database/ownership.md (the authority)."""
    result = {}
    full = os.path.join(root, OWNERSHIP)
    if not os.path.isfile(full):
        return result
    with open(full, encoding='utf-8', errors='replace') as f:
        for line in f:
            m = OWNER_ROW.match(line)
            if m:
                result[m.group(1)] = m.group(2).strip()
    return result


def owner_tests(tables, root='.'):
    """Spec files of the services that own the changed tables (backend-relative)."""
    apps = set()
    owners = owner_map(root)
    for table in tables:
        owner = owners.get(table, '')
        if owner.endswith('-service'):
            apps.add(os.path.join('apps', owner))
    tests = []
    for app in sorted(apps):
        base = os.path.join(root, 'backend', app)
        for directory, _, names in os.walk(base):
            for name in names:
                if name.endswith(SPEC_ENDINGS):
                    full = os.path.join(directory, name)
                    tests.append(os.path.relpath(full, os.path.join(root, 'backend')).replace('\\', '/'))
    return sorted(set(tests))


def best_candidate(candidates):
    """candidates: (sha, changed_files_or_None, priority). Fewest files wins;
    on a tie prefer the current branch (priority 0)."""
    valid = [(len(files), priority, sha) for sha, files, priority in candidates if files is not None]
    return sorted(valid)[0][2] if valid else None


def decide(paths, root='.'):
    """Pure decision from a set/list of changed paths. Returns the plan fields."""
    paths = set(paths)
    db_paths = [f for f in paths if f.startswith('database/postgres/')]
    db_only = bool(db_paths) and all(
        f.startswith(MIGRATIONS) or f == SCHEMA for f in db_paths
    )
    touched = tables_from(db_only and paths or [], root)
    # A schema-only change cannot be tied to tables safely: keep the full suite.
    # A migration/schema change gets a database check instead of the full suite.
    dbcheck = bool(db_only) and bool(touched) and (
        SCHEMA in paths or any(p.startswith(MIGRATIONS) for p in paths)
    )
    db_tests = owner_tests(touched, root) if dbcheck else []

    backend = frontend = 'none'
    gateway = coverage = False
    backend_src, frontend_src = [], []
    for f in sorted(paths):
        if f.endswith('.md'):
            continue
        if matches(f, CI_ONLY):
            continue
        if matches(f, BACKEND_RELATED):
            backend = max(backend, 'related', key=('none', 'related', 'full').index)
            continue
        if matches(f, CI_PIPELINE):
            backend = max(backend, 'related', key=('none', 'related', 'full').index)
            frontend = max(frontend, 'related', key=('none', 'related', 'full').index)
            continue
        if matches(f, ROOT_DEV):
            continue
        if matches(f, GATEWAY_INPUTS):
            gateway = True
            continue
        if matches(f, EVERYTHING_FULL):
            backend = frontend = 'full'
            gateway = True
        elif f.startswith('database/postgres/'):
            if dbcheck:
                backend = 'related'
            else:
                backend = 'full'
        elif f.startswith(('backend/', 'services/identity-access/')):
            if is_auth(f) and is_spec(f):
                backend = max(backend, 'related', key=('none', 'related', 'full').index)
            elif is_auth(f):
                coverage = True
                backend = max(backend, 'related', key=('none', 'related', 'full').index)
            else:
                needs_full = matches(f, BACKEND_FULL) or f.startswith('services/')
                backend = 'full' if needs_full else max(backend, 'related', key=('none', 'related', 'full').index)
            if f.startswith('backend/') and f.endswith('.ts'):
                backend_src.append(f[len('backend/'):])
        elif f.startswith('frontend/mobile/'):
            pass  # the phone app gets its own checks when it has code
        elif f.startswith(('frontend/', 'apps/web/')):
            if matches(f, FRONTEND_FULL) or f.startswith('apps/'):
                frontend = 'full'
            else:
                frontend = max(frontend, 'related', key=('none', 'related', 'full').index)
            if matches(f, FRONTEND_BUILD):
                continue
            if f.endswith(('.ts', '.tsx')):
                if f.startswith('frontend/web/'):
                    frontend_src.append(f[len('frontend/web/'):])
                elif f.startswith('frontend/shared/'):
                    frontend_src.append('../shared/' + f[len('frontend/shared/'):])
        elif f.startswith('infra/gateway/'):
            gateway = True
        elif matches(f, NO_CODE):
            pass
        else:  # unknown path: be safe
            backend = frontend = 'full'

    if dbcheck:
        backend_src = sorted(set(backend_src + db_tests))
    if backend == 'related' and len(backend_src) > MAX_RELATED_FILES:
        backend = 'full'
    if frontend == 'related' and len(frontend_src) > MAX_RELATED_FILES:
        frontend = 'full'
    if backend == 'full':
        coverage = coverage or any(is_auth(f) and not is_spec(f) for f in paths)

    exists = lambda p: os.path.isfile(os.path.join(root, p))
    container = backend == 'full' or any(matches(f, CONTAINER) for f in paths)
    return {
        'backend': backend, 'frontend': frontend, 'gateway': gateway,
        'coverage': coverage, 'dbcheck': dbcheck, 'container': container,
        'backend_files': [p for p in backend_src if exists(os.path.join('backend', p))],
        'frontend_files': [p for p in frontend_src if exists(os.path.join('frontend/web', p))],
    }


def write_plan(why, backend='none', frontend='none', gateway=False, coverage=False, dbcheck=False,
               container=False, backend_files=(), frontend_files=(), changed=None, base=None, base_of=None):
    """changed: files still present for the secret scan; None = scan everything."""
    with open(ENV['GITHUB_OUTPUT'], 'a') as out:
        out.write(f"backend={backend}\nfrontend={frontend}\ngateway={str(gateway).lower()}\n"
                  f"coverage={str(coverage).lower()}\ndbcheck={str(dbcheck).lower()}\n"
                  f"container={str(container).lower()}\n")
    lists = (('backend', backend_files), ('frontend', frontend_files),
             ('changed', ['ALL'] if changed is None else changed))
    for name, files in lists:
        with open(os.path.join(ENV.get('RUNNER_TEMP', '/tmp'), f'ci-{name}-files.txt'), 'w') as f:
            f.write('\n'.join(files) + ('\n' if files else ''))
    print(f'PLAN backend={backend} frontend={frontend} gateway={str(gateway).lower()} '
          f'coverage={str(coverage).lower()} dbcheck={str(dbcheck).lower()} container={str(container).lower()} - {why}')
    with open(os.path.join(ENV.get('RUNNER_TEMP', '/tmp'), 'ci-plan.json'), 'w') as out:
        json.dump({
            'backend': backend, 'frontend': frontend, 'gateway': bool(gateway),
            'coverage': bool(coverage), 'dbcheck': bool(dbcheck), 'container': bool(container), 'why': why,
            'backend_files': len(backend_files), 'frontend_files': len(frontend_files),
            'scanned': None if changed is None else len(changed),
            'base': base, 'base_of': base_of, 'run_id': ENV.get('GITHUB_RUN_ID'),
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


def changed_since(base, sha):
    """Files changed from base to sha, or None when base is not an ancestor."""
    files, page = [], 1
    while True:
        try:
            cmp = api(f'compare/{base}...{sha}?per_page=100&page={page}')
        except (urllib.error.URLError, ValueError):
            return None
        if page == 1 and cmp.get('status') not in ('ahead', 'identical'):
            return None
        batch = [(f['filename'], f.get('status', ''), f.get('previous_filename')) for f in cmp.get('files', [])]
        files += batch
        if len(batch) < 100 or len(files) >= 3000:
            return files if len(files) < 3000 else None
        page += 1


def main():
    event = ENV.get('EVENT', '')
    sha = ENV.get('SHA', '')
    branch = ENV.get('HEAD_REF') or ENV.get('REF_NAME', '')
    pr_base = ENV.get('PR_BASE', '')

    if ENV.get('FULL', '').lower() == 'true':
        write_plan('started by hand with full=true', 'full', 'full', True, dbcheck=True, container=True)

    all_runs = passed_runs()
    if event != 'pull_request':
        if sha in all_runs:
            write_plan(f'commit {sha[:12]} already passed CI', changed=[])
        # Same code under another commit (a merge that changed nothing, or the
        # commit already tested on another branch). The newest green runs only,
        # looked up side by side: one API call each.
        tree = subprocess.run(['git', 'rev-parse', 'HEAD^{tree}'], capture_output=True, text=True).stdout.strip()

        def tree_of(green):
            try:
                return green, api(f'git/commits/{green}')['tree']['sha']
            except (urllib.error.URLError, KeyError, ValueError):
                return green, None

        with ThreadPoolExecutor(max_workers=PARALLEL_CALLS) as pool:
            for green, green_tree in pool.map(tree_of, all_runs[:MAX_TREE_CHECKS]):
                if tree and green_tree == tree:
                    write_plan(f'identical code (commit {green[:12]}) already passed CI', changed=[])

    # Pick the green ancestor with the smallest diff, across branches. Only the
    # newest few green runs of each place are compared, side by side: comparing
    # every green run made this step take up to 90 s.
    branch_runs = passed_runs(branch)[:5] if branch else []
    picks = branch_runs + passed_runs('development')[:3] + passed_runs('main')[:1] + all_runs[:5]
    picks = [g for g in dict.fromkeys(picks) if g != sha][:MAX_CANDIDATES]
    with ThreadPoolExecutor(max_workers=PARALLEL_CALLS) as pool:
        diffs = dict(zip(picks, pool.map(lambda g: changed_since(g, sha), picks)))
    candidates = [(g, diffs[g], 0 if g in branch_runs else 1) for g in picks]
    base = best_candidate(candidates)
    files = diffs.get(base) if base else None
    if base is None and event == 'pull_request' and pr_base:
        base = pr_base
        files = changed_since(base, sha)
    if base is None:
        write_plan(f'no green run of {branch or "this branch"} or development to compare with: full CI',
                   'full', 'full', True, container=True)

    if files is None:
        write_plan(f'cannot compare with {base[:12]}: full CI', 'full', 'full', True, container=True)
    print(f'Compared with {base[:12]}; {len(files)} file(s) changed:')
    paths = set()
    for name, status, previous in files:
        print(f'  {status:9} {name}')
        paths.add(name)
        if previous:
            paths.add(previous)

    plan = decide(paths, root='.')
    write_plan(
        f'changes since green run {base[:12]}',
        backend=plan['backend'], frontend=plan['frontend'], gateway=plan['gateway'],
        coverage=plan['coverage'], dbcheck=plan['dbcheck'], container=plan['container'],
        backend_files=plan['backend_files'], frontend_files=plan['frontend_files'],
        changed=sorted(p for p in paths if os.path.isfile(p)),
        base=base,
    )


if __name__ == '__main__':
    main()

