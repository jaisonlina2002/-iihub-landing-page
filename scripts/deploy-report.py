#!/usr/bin/env python3
"""Writes the deploy run summary: did it reach staging, which job stopped it,
and WHAT was deployed - every commit since the last successful deploy, so
anyone can see what changed or was fixed.

Runs as the last job of deploy.yml, also when an earlier job failed.
Env: GH_TOKEN, REPO, SHA (the commit being deployed), RUN_ID (this run),
     SERVER (repo URL), NEEDS = toJSON(needs) (each job's result).
Prints Markdown; deploy.yml appends it to $GITHUB_STEP_SUMMARY.
"""
import json
import os
import re
import urllib.error
import urllib.request

REPO, SHA = os.environ.get('REPO', ''), os.environ.get('SHA', '')
RUN_ID = int(os.environ.get('RUN_ID') or 0)
SERVER = os.environ.get('SERVER', 'https://github.com')
NEEDS = json.loads(os.environ.get('NEEDS') or '{}')
MAX_LISTED = 60

# Job id -> what it does, in run order (deploy.yml).
JOBS = [
    ('preflight', 'Checks', 'Confirmation phrase, development only, CI passed for this commit'),
    ('build', 'Build', 'API and website images built (or reused) and scanned'),
    ('deploy', 'Deploy', 'New images running on the staging server, database migrated'),
    ('smoke', 'Live check', 'Website, sign-in page, API health and access control answer'),
    ('registry-cleanup', 'Clean-up', 'Kept the 5 newest images in the registry'),
]
ICON = {'success': '✅ Done', 'failure': '❌ Failed', 'skipped': '➖ Not run', 'cancelled': '⚪ Stopped'}
HINT = {
    'preflight': 'Type "deploy" exactly, run from development, and wait until CI is green for this commit.',
    'build': 'An image did not build, or the scan found a high or critical vulnerability with a fix: open the Build job.',
    'deploy': 'The server did not take the new version (migration or health check). Staging keeps running the previous version; open the Deploy job.',
    'smoke': 'The new version is running but a page or the API does not answer. Check the site; roll back with docs/runbooks/deployment-rollback.md.',
    'registry-cleanup': 'Only the image clean-up failed; the deploy itself is fine.',
}


def api(path):
    req = urllib.request.Request(f'https://api.github.com/repos/{REPO}/{path}', headers={
        'Authorization': f"Bearer {os.environ.get('GH_TOKEN', '')}", 'Accept': 'application/vnd.github+json'})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def previous_deploy():
    """The commit the last successful deploy (before this run) put on staging."""
    runs = api('actions/workflows/deploy.yml/runs?status=success&per_page=20')['workflow_runs']
    for run in runs:
        if run['id'] != RUN_ID and run['head_sha'] != SHA:
            return run['head_sha'], run.get('run_started_at') or run.get('created_at', '')
    return None, ''


KINDS = [  # conventional-commit prefix -> heading
    ('fix', '🐞 Fixes'),
    ('feat', '✨ New'),
    ('perf', '⚡ Faster'),
    ('security', '🔒 Security'),
]


def kind_of(title):
    m = re.match(r'^(\w+)(\([^)]*\))?!?:', title)
    word = (m.group(1).lower() if m else '')
    for prefix, heading in KINDS:
        if word == prefix:
            return heading
    return '🧰 Other changes'


def area_of(title):
    m = re.match(r'^\w+\(([^)]*)\)', title)
    return m.group(1) if m else ''


def plain(title):
    """The commit title without its 'fix(web):' prefix."""
    return re.sub(r'^\w+(\([^)]*\))?!?:\s*', '', title)


def changes_section(prev):
    out = []
    if not prev:
        out.append('_No earlier successful deploy found, so the change list cannot be compared._\n')
        return out
    try:
        cmp = api(f'compare/{prev}...{SHA}')
    except urllib.error.HTTPError as e:
        out.append(f'_Could not compare with the previous deploy ({e.code})._\n')
        return out
    commits = cmp.get('commits', [])
    merges = [c for c in commits if len(c.get('parents', [])) > 1]
    work = [c for c in commits if len(c.get('parents', [])) <= 1]
    link = f'{SERVER}/{REPO}/compare/{prev[:12]}...{SHA[:12]}'
    out.append(f'### What changed since the last deploy\n')
    out.append(f'Last deploy: [`{prev[:8]}`]({SERVER}/{REPO}/commit/{prev}) → now: '
               f'[`{SHA[:8]}`]({SERVER}/{REPO}/commit/{SHA}) · '
               f'{len(work)} commit(s), {len(merges)} merge(s) · [all file changes]({link})\n')
    if cmp.get('status') == 'behind':
        out.append('⚠️ **This deploy goes back to an OLDER version** than the one that was on staging.\n')
    if not work:
        out.append('_No new commits: the same code was deployed again._\n')
        return out
    groups = {}
    for c in work:
        title = c['commit']['message'].splitlines()[0].strip()
        groups.setdefault(kind_of(title), []).append(c)
    order = [h for _, h in KINDS] + ['🧰 Other changes']
    listed = 0
    for heading in order:
        items = groups.get(heading, [])
        if not items:
            continue
        out.append(f'**{heading}** ({len(items)})\n')
        for c in items:
            if listed >= MAX_LISTED:
                break
            title = c['commit']['message'].splitlines()[0].strip()
            area = area_of(title)
            who = (c.get('author') or {}).get('login') or c['commit']['author']['name']
            sha = c['sha']
            tag = f' `{area}`' if area else ''
            out.append(f'- {plain(title)}{tag} — [`{sha[:8]}`]({SERVER}/{REPO}/commit/{sha}) by {who}')
            listed += 1
        out.append('')
    if len(work) > listed:
        out.append(f'_... and {len(work) - listed} more: open "all file changes" above._\n')
    files = cmp.get('files', [])
    if files:
        areas = {}
        for f in files:
            top = f['filename'].split('/')[0]
            areas[top] = areas.get(top, 0) + 1
        parts = ', '.join(f'{k} {v}' for k, v in sorted(areas.items(), key=lambda kv: -kv[1]))
        more = '+' if len(files) >= 300 else ''
        out.append(f'<sub>Files changed by folder: {parts}{more}</sub>\n')
    return out


def main():
    results = {job: (NEEDS.get(job) or {}).get('result', 'skipped') for job, _, _ in JOBS}
    failed = [job for job, _, _ in JOBS if results[job] == 'failure' and job != 'registry-cleanup']
    deployed = results['deploy'] == 'success'
    out = []
    short = SHA[:8]
    commit = f'[`{short}`]({SERVER}/{REPO}/commit/{SHA})'
    if failed:
        names = ' and '.join(dict((j, n) for j, n, _ in JOBS)[j] for j in failed)
        where = ('Staging runs the new version, but the live check failed.' if deployed
                 else 'Staging still runs the previous version.')
        out.append(f'## ❌ Deploy of {commit} failed: {names}\n')
        out.append(f'{where}\n')
    elif any(r == 'cancelled' for r in results.values()):
        out.append(f'## ⚪ Deploy of {commit} was stopped\n')
    elif deployed:
        out.append(f'## ✅ {commit} is live on staging\n')
    else:
        out.append(f'## ➖ Nothing was deployed ({commit})\n')

    out += ['| Step | Result | What it does |', '|---|---|---|']
    for job, name, what in JOBS:
        out.append(f'| **{name}** | {ICON.get(results[job], results[job])} | {what} |')
    out.append('')
    for job in failed + (['registry-cleanup'] if results['registry-cleanup'] == 'failure' else []):
        out.append(f'**How to fix ({dict((j, n) for j, n, _ in JOBS)[job]}):** {HINT[job]}\n')

    try:
        prev, _ = previous_deploy()
        out += changes_section(prev)
    except (urllib.error.URLError, KeyError, ValueError) as e:
        out.append(f'_Could not read the change list ({e})._\n')
    print('\n'.join(out))


if __name__ == '__main__':
    main()
