#!/usr/bin/env python3
"""Deploy gate: only code that passed CI goes to staging (deploy.yml, preflight).

Passes when, for the commit being deployed (SHA):
  1. CI passed on this commit, or
  2. CI passed on a commit with exactly the same files (a merge that changed
     nothing), or
  3. CI passed on an earlier commit of this history and everything changed
     since then is a file CI never checks (docs, notes, server files:
     scripts/ci_paths.py) - such pushes do not start CI at all.
Env: GH_TOKEN, REPO, SHA. Exit 0 = may deploy.
"""
import json
import os
import sys
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ci_paths import is_no_code  # noqa: E402

REPO, SHA = os.environ['REPO'], os.environ['SHA']


def api(path):
    req = urllib.request.Request(f'https://api.github.com/repos/{REPO}/{path}', headers={
        'Authorization': f"Bearer {os.environ['GH_TOKEN']}", 'Accept': 'application/vnd.github+json'})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def ok(msg):
    print(msg)
    sys.exit(0)


green = list(dict.fromkeys(r['head_sha'] for r in api('actions/workflows/ci.yml/runs?status=success&per_page=50')['workflow_runs']))
if SHA in green:
    ok(f'CI passed for {SHA[:12]}.')
tree = api(f'git/commits/{SHA}')['tree']['sha']
for s in green:
    try:
        if api(f'git/commits/{s}')['tree']['sha'] == tree:
            ok(f'Identical code passed CI ({s[:12]}).')
    except urllib.error.URLError:
        pass
for s in green:
    try:
        cmp = api(f'compare/{s}...{SHA}?per_page=100')
    except urllib.error.URLError:
        continue
    if cmp.get('status') != 'ahead':
        continue
    files = [f['filename'] for f in cmp.get('files', [])]
    if len(files) < 100 and all(is_no_code(f) for f in files):
        ok(f'CI passed for {s[:12]}; since then only files CI does not check changed ({len(files)}).')
    break  # the nearest green ancestor decides
print(f'::error::Commit {SHA[:12]} has not passed CI. Wait for CI on development to finish green '
      '(or start it: Actions -> IIHub AEMS CI Pipeline -> Run workflow), then deploy.')
sys.exit(1)
