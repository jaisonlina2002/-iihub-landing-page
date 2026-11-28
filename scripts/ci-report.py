#!/usr/bin/env python3
"""Writes the CI run summary: a pass/fail line per part, and for every failed
step the lines that say why (failing tests, type errors, lint findings, ...).

Runs as the last step of ci.yml, also when earlier steps failed.
Env: STEPS = toJSON(steps) (each step's outcome, by step id).
Reads: $RUNNER_TEMP/ci-logs/<step id>.log (kept by scripts/ci-step.sh) and
$RUNNER_TEMP/ci-plan.json (written by scripts/ci-plan.py).
Prints Markdown; ci.yml appends it to $GITHUB_STEP_SUMMARY.
"""
import json
import os
import re

TEMP = os.environ.get('RUNNER_TEMP', '/tmp')
STEPS = json.loads(os.environ.get('STEPS') or '{}')
MAX_LINES = 25

# Part -> [(step id, what the step checks)], in run order.
PARTS = [
    ('Set-up', [('readme', 'Every folder has a README'), ('planner', 'Planner rules'), ('decide', 'Decide what runs')]),
    ('Secret scan', [('secrets', 'No secrets in the code')]),
    ('Backend', [
        ('be_dbs', 'Test databases'), ('be_prestart', 'prestart:dev check'), ('be_install', 'Install'),
        ('be_audit', 'Dependency vulnerabilities'), ('be_lint', 'Lint'), ('be_tsc', 'Type check'),
        ('be_migrate', 'Migrations'), ('be_dbcheck', 'Database check (schema, drift)'), ('be_test', 'Tests'),
        ('be_cov', 'Auth coverage gate'), ('be_e2e', 'E2E tests'), ('be_build', 'Build'),
    ]),
    ('Frontend', [
        ('fe_install', 'Install'), ('fe_audit', 'Dependency vulnerabilities'), ('fe_lint', 'Lint'),
        ('fe_tsc', 'Type check'),
        ('fe_test', 'Tests'), ('fe_build', 'Build'),
    ]),
    ('Gateway', [('gateway', 'Gateway checks')]),
]

ANSI = re.compile(r'\x1b\[[0-9;]*[A-Za-z]')


def log_lines(step):
    try:
        with open(os.path.join(TEMP, 'ci-logs', f'{step}.log'), encoding='utf-8', errors='replace') as f:
            return [ANSI.sub('', line.rstrip()) for line in f]
    except OSError:
        return []


def unique(lines):
    return list(dict.fromkeys(line for line in lines if line.strip()))


def jest(lines):
    """Failing test files, each failing test, and the first line of its error."""
    out = []
    for i, line in enumerate(lines):
        if line.startswith('FAIL '):
            out.append(line)
        elif line.strip().startswith('● ') and 'Console' not in line:
            out.append('  ' + line.strip())
            for nxt in lines[i + 1:i + 12]:
                s = nxt.strip()
                if re.match(r'(\w*Error|Expected|Received|expect\(|Cannot|Timeout|thrown)', s):
                    out.append('      ' + s[:200])
                    break
    tail = [l for l in lines if re.match(r'^(Tests|Test Suites):', l)]
    return unique(out) + tail[-2:]


def typescript(lines):
    return unique(l for l in lines if re.search(r'error TS\d+', l))


def lint(lines):
    out = []
    for l in lines:
        s = l.strip()
        if re.match(r'^[×!x] ', s) or '╭─[' in s or re.match(r'^\./\S+$', s) \
                or re.match(r'^\d+:\d+\s+(Error|Warning)', s) or re.search(r'\d+ (errors?|warnings?)\b', s):
            out.append(s)
    return unique(out)


def audit(lines):
    out = []
    for i, l in enumerate(lines):
        if l.startswith('Severity:'):
            out.append(f'{lines[i - 1].strip()} - {l.strip()}' if i else l)
        elif re.search(r'\d+ (high|critical|moderate|low)? ?severity vulnerabilit', l) or re.match(r'^\d+ vulnerabilit', l):
            out.append(l.strip())
    return unique(out)


def secrets(lines):
    return unique(l.strip() for l in lines if re.match(r'^\s*(Finding|RuleID|File|Line):', l))


def build(lines):
    keep = re.compile(r'(Type error|Failed to compile|Module not found|error TS\d+|Error:|^\./\S+:\d+)')
    return unique(l.strip() for l in lines if keep.search(l))


def coverage(lines):
    return unique(l for l in lines if re.search(r'COVERAGE GATE|MODULE|LOWEST|=\d', l) and '%' in l or 'GATE' in l)


def migrate(lines):
    return unique(l.strip() for l in lines if re.search(r'(Error|P\d{4}|failed|::error::)', l))


EXTRACT = {
    'be_test': jest, 'fe_test': jest, 'be_e2e': jest,
    'be_tsc': typescript, 'fe_tsc': typescript, 'be_lint': lint, 'fe_lint': lint,
    'be_audit': audit, 'fe_audit': audit, 'secrets': secrets,
    'be_build': build, 'fe_build': build, 'be_cov': coverage, 'be_migrate': migrate,
}

HINT = {
    'be_test': 'Fix the failing tests (or the code they test) and push again.',
    'fe_test': 'Fix the failing tests (or the code they test) and push again.',
    'be_e2e': 'The API did not start or answer as expected; fix and push again.',
    'be_tsc': 'Fix the type errors listed and push again (backend tests, e2e and build are skipped until it passes).',
    'fe_tsc': 'Fix the type errors listed and push again (frontend tests and build are skipped until it passes).',
    'be_lint': 'Fix the lint findings listed (unused imports are the usual cause) and push again.',
    'fe_lint': 'Fix the lint findings listed and push again.',
    'be_audit': 'A production dependency has a high or critical vulnerability: upgrade it (npm audit shows the fix).',
    'fe_audit': 'A production dependency has a high or critical vulnerability: upgrade it (npm audit shows the fix).',
    'secrets': 'A secret is in the code. Remove it, rotate it (treat it as leaked), and push again.',
    'be_build': 'The backend does not build; fix the errors listed.',
    'fe_build': 'The website does not build; fix the errors listed.',
    'be_cov': 'Sign-in code is below 90% test coverage: add tests for the new code.',
    'be_migrate': 'A database migration failed: fix the migration SQL.',
    'readme': 'A folder has no README.md, or ci.yml and scripts/ci_paths.py list different ignored files.',
    'be_dbs': 'The test databases did not start: usually a runner problem; re-run the job.',
    'be_install': 'npm ci failed: package.json and package-lock.json probably differ; run npm install and commit the lock file.',
    'fe_install': 'npm ci failed: package.json and package-lock.json probably differ; run npm install and commit the lock file.',
}

ICON = {'success': '✅ Passed', 'failure': '❌ Failed', 'skipped': '➖ Not run', 'cancelled': '⚪ Stopped'}


def outcome(step):
    return (STEPS.get(step) or {}).get('outcome', 'skipped')


def load_plan():
    try:
        with open(os.path.join(TEMP, 'ci-plan.json'), encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


PLAN = load_plan()


def n_files(n):
    return f'{n} changed file' + ('' if n == 1 else 's')


def checked(part, state):
    """What this part checked (or why it did not run), in plain words."""
    if part == 'Set-up':
        return 'Every folder has a README; decided what to check'
    if part == 'Secret scan':
        s = PLAN.get('scanned')
        if s is None:
            return 'Looked for passwords and keys in every file'
        return 'Nothing changed to scan' if s == 0 else f'Looked for passwords and keys in {n_files(s)}'
    if part == 'Gateway':
        return 'Started the gateway and tested its routes' if PLAN.get('gateway') else 'No gateway files changed'
    key, what = ('backend', 'API') if part == 'Backend' else ('frontend', 'website')
    mode = PLAN.get(key)
    if mode == 'none' or (state == 'skipped' and not mode):
        return f'No {part.lower()} files changed'
    if mode == 'full':
        return f'Everything: lint, types, the full test suite, build ({what})'
    if mode == 'related':
        extra = ' plus the database check' if part == 'Backend' and PLAN.get('dbcheck') else ''
        cov = ' with auth/OTP coverage' if part == 'Backend' and PLAN.get('coverage') else ''
        return f'Lint, types, build, and the tests for {n_files(PLAN.get(key + "_files", 0))}{extra}{cov}'
    return ''


rows, failed = [], []
for part, steps in PARTS:
    results = {s: outcome(s) for s, _ in steps}
    bad = [(s, label) for s, label in steps if results[s] == 'failure']
    if bad:
        state = 'failure'
        failed += [(part, s, label) for s, label in bad]
    elif any(r == 'cancelled' for r in results.values()):
        state = 'cancelled'
    elif all(r == 'skipped' for r in results.values()):
        state = 'skipped'
    else:
        state = 'success'
    detail = checked(part, state)
    if bad:
        detail = 'Failed at: ' + ', '.join(label for _, label in bad) + '. ' + detail
    rows.append(f'| **{part}** | {ICON[state]} | {detail} |')

WHY = {
    'already passed': f'This exact code already passed CI in run {PLAN.get("run_id", "?")}, so nothing needed checking again.',
    'identical code': f'The same code already passed CI on another commit, in run {PLAN.get("run_id", "?")}, so nothing needed checking again.',
    'started by hand': 'Started by hand with "full": everything was checked.',
    'no green run': 'No earlier green run to compare with, so everything was checked.',
    'changes since': 'Only what changed since the last green run was checked.',
}
why_raw = PLAN.get('why', '')
why = next((v for k, v in WHY.items() if k in why_raw), why_raw)

out = []
if failed:
    parts = list(dict.fromkeys(p for p, _, _ in failed))
    out.append(f'## ❌ CI failed: {" and ".join(parts)}\n')
    out.append('Fix what is listed under **What failed** below, then push again.\n')
else:
    out.append('## ✅ CI passed\n')
    out.append('Nothing to fix. You can move on, or merge when ready.\n')
if why:
    out.append(f'*{why}*  \n<sub>{why_raw}</sub>\n')
out += ['| Part | Result | What was checked |', '|---|---|---|', *rows, '']
out.append('<sub>➖ Not run: nothing in that part changed, so there was nothing to check.</sub>\n')

if failed:
    out.append('### What failed\n')
    for part, step, label in failed:
        lines = log_lines(step)
        reason = EXTRACT.get(step, lambda _: [])(lines)
        if not reason:  # no known pattern: the last lines the step printed
            reason = [l for l in lines if l.strip()][-15:]
        more = len(reason) - MAX_LINES
        reason = reason[:MAX_LINES] + ([f'... and {more} more line(s): open the step log'] if more > 0 else [])
        out.append(f'#### {part}: {label}')
        if step in HINT:
            out.append(f'\n**How to fix:** {HINT[step]}\n')
        fence = chr(96) * 3
        body = '\n'.join(reason).replace(fence, "'''") or '(the step printed nothing; open its log)'
        out += [fence + 'text', body, fence, '']
    out.append('Full output: click **CI** on the left, then the failed step.\n')

print('\n'.join(out))
