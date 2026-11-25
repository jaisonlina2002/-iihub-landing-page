#!/usr/bin/env python3
"""Writes the Playwright smoke run summary: ✅/❌ for the live staging site,
one row per check, and for every failed check the first lines of its error.

Runs as the last step of playwright-smoke.yml, also when the smoke failed.
Env: RESULTS (Playwright's JSON report), BASE_URL, SIGNED_IN ('true' when the
smoke account secrets are set). Prints Markdown for $GITHUB_STEP_SUMMARY.
"""
import json
import os
import re

ANSI = re.compile(r'\x1b\[[0-9;]*[A-Za-z]')
ICON = {'passed': '✅ Passed', 'failed': '❌ Failed', 'timedOut': '❌ Timed out',
        'skipped': '➖ Skipped', 'interrupted': '⚪ Stopped'}


def walk(suite, path=()):
    """Yields (title path, spec) for every spec in a Playwright JSON suite tree."""
    here = path + ((suite.get('title'),) if suite.get('title') else ())
    for spec in suite.get('specs', []):
        yield here, spec
    for child in suite.get('suites', []):
        yield from walk(child, here)


def outcome(spec):
    results = [r for t in spec.get('tests', []) for r in t.get('results', [])]
    if not results:
        return 'skipped', ''
    last = results[-1]
    status = last.get('status', 'skipped')
    err = (last.get('error') or {}).get('message', '')
    return status, ANSI.sub('', err)


def main():
    base = os.environ.get('BASE_URL', '')
    signed_in = os.environ.get('SIGNED_IN') == 'true'
    try:
        with open(os.environ.get('RESULTS', ''), encoding='utf-8') as f:
            report = json.load(f)
    except (OSError, ValueError):
        print('## ❌ Smoke did not run\n')
        print('No test results: the install or Chromium step failed before the checks started. Open the failed step.\n')
        return
    rows, failed = [], []
    for path, spec in (item for s in report.get('suites', []) for item in walk(s)):
        status, err = outcome(spec)
        name = ' › '.join([p for p in path if not p.endswith('.ts')] + [spec.get('title', '')]).strip(' ›')
        rows.append(f'| {name} | {ICON.get(status, status)} |')
        if status in ('failed', 'timedOut'):
            failed.append((name, err))
    total = len(rows)
    if failed:
        print(f'## ❌ Staging smoke failed: {len(failed)} of {total} checks\n')
        print(f'Site: {base}. Something a user does on staging is broken: see **What failed** below.\n')
    else:
        print(f'## ✅ Staging works: {total} checks passed\n')
        print(f'Site: {base}.\n')
    if not signed_in:
        print('_Signed-in checks were skipped: the STAGING_SMOKE_EMAIL / STAGING_SMOKE_PASSWORD secrets are not set._\n')
    print('| Check | Result |')
    print('|---|---|')
    print('\n'.join(rows) + '\n')
    if failed:
        print('### What failed\n')
        fence = chr(96) * 3
        for name, err in failed:
            lines = [l for l in err.splitlines() if l.strip()][:12]
            print(f'#### {name}')
            print(fence + 'text')
            print('\n'.join(lines).replace(fence, "'''") or '(no error text; open the step log)')
            print(fence + '\n')
        print('Screenshots and traces of failed checks: the step log, or run the smoke again.\n')


if __name__ == '__main__':
    main()
