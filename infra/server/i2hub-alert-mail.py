#!/usr/bin/env python3
"""Writes the alert emails of i2hub-alert in plain words (installed next to it
as /usr/local/sbin/i2hub-alert-mail.py).

Reads one item per line on stdin:  kind|level|key|message
  kind   new | still | fixed
  level  critical | warning | ok
  key    the check that fired (disk:/srv/media, container:i2hub-core, site:web, ...)
Prints JSON {"subject", "text", "html"} for the CPaaS email API.
Env: SITE (e.g. staging.i2hub.in), HOST, WHEN, TEST=1 for a sample.
"""
import html
import json
import os
import re
import sys

SITE = os.environ.get('SITE') or 'staging'
HOST = os.environ.get('HOST', '')
WHEN = os.environ.get('WHEN', '')
TEST = os.environ.get('TEST') == '1'

PARTS = {
    'i2hub-proxy': ('the HTTPS front door (proxy)', 'Nobody can open the website, the app or pictures.'),
    'i2hub-gateway': ('the API gateway', 'The app cannot load data: sign-in, feed and profiles fail. The website pages may still open.'),
    'i2hub-web': ('the website (web)', 'The website does not open.'),
    'i2hub-core': ('the API (core)', 'Sign-in, profiles, organisations, messages and notifications stop working.'),
    'i2hub-content': ('the posts API (content)', 'Feed, posts, comments, attachments and applications stop working. Sign-in and profiles still work.'),
    'i2hub-async': ('background jobs (async)', 'The site works, but emails, alerts, upload virus checks and image processing wait until it is back. Nothing is lost.'),
    'i2hub-processor': ('the image processor', 'New pictures and photos stay "processing" until it is back.'),
    'i2hub-nats': ('the event bus (NATS)', 'Events between parts of the system wait in the database until it is back. Nothing is lost.'),
    'i2hub-postgres': ('the main database (Postgres)', 'Almost everything stops: sign-in, feed, posts, profiles.'),
    'i2hub-mongo': ('the notifications database (Mongo)', 'Notifications stop, and the API reports itself unhealthy.'),
    'i2hub-redis': ('the cache (Redis)', 'Sign-in limits, sessions and live updates fail; the site becomes slow or errors.'),
}
DISKS = {
    '/': ('Server disk', 'If it fills up, the databases and the site stop.', 'Run "i2hub disk" to see what grew; old Docker images and logs are the usual cause.'),
    '/srv/i2hub/data': ('Database disk', 'When full, the databases stop and the whole site goes down.', 'Grow it while the site runs: sudo i2hub-data-disk grow <size>, e.g. 80G.'),
    '/srv/media': ('Uploads disk', 'When full, new uploads (photos, documents) fail. Existing files are safe.', 'Grow it: sudo i2hub-media-disk grow <size>, e.g. 80G.'),
    '/srv/runner': ('CI build area', 'When full, CI runs and deploys fail. The live site is not affected.', 'Usually clears itself after the next CI run; otherwise ask the developers to check the runner clean-up.'),
}


def explain(key, msg):
    """(title, what it means, what to do) in plain words."""
    pct = (re.search(r'(\d+)%', msg) or [None, ''])[1]
    if key.startswith('disk:'):
        name, means, todo = DISKS.get(key[5:], (f'Disk {key[5:]}', 'If it fills up, things stop working.', 'Free space or grow the disk.'))
        return f'{name} is {pct}% full', means, todo
    if key.startswith('container:'):
        c = key.split(':', 1)[1]
        name, means = PARTS.get(c, (c, 'Part of the site is not working.'))
        state = 'is not running' if 'unhealthy' not in msg else 'is running but failing its health check'
        return (f'{name[0].upper() + name[1:]} {state}', means,
                f'Look at its log: i2hub logs {c.replace("i2hub-", "")}. Restart it: i2hub restart {c.replace("i2hub-", "")}. If it keeps failing, redeploy from GitHub Actions.')
    if key == 'containers:count':
        m = re.search(r'Only (\d+) of (\d+)', msg)
        n = f'{m[1]} of {m[2]}' if m else 'not all'
        return (f'Only {n} parts of the site are running', 'Some features are down; the other alerts in this email say which.',
                'Run "i2hub status" to see which part is stopped.')
    if key == 'site:web':
        return ('The website is not answering', 'Visitors cannot open the website.',
                'Run "i2hub status". If a part is stopped, restart it; otherwise check the proxy log: i2hub logs proxy.')
    if key == 'site:api':
        return ('The app\'s API is not answering', 'Sign-in, feed and profiles fail for everyone.',
                'Run "i2hub status", then i2hub logs core and i2hub logs gateway.')
    if key == 'service:clamav-daemon':
        return ('The virus scanner is off', 'Uploads are kept waiting and not shown until it is back. Nothing unsafe is shown.',
                'Restart it: i2hub restart clamav. Logs: i2hub logs clamav.')
    if key == 'service:clamav-freshclam':
        return ('Virus list updates are off', 'The scanner keeps working with the list it has, which slowly gets out of date.',
                'Restart it: sudo systemctl restart clamav-freshclam.')
    if key == 'clamav:signatures':
        return ('The virus list is out of date or missing', 'New viruses may not be recognised.',
                'Check updates: sudo systemctl status clamav-freshclam.')
    if key == 'uploads:waiting':
        return ('Uploads are stuck waiting for the virus scan', 'People\'s new files are not shown to anyone yet.',
                'Check the scanner (i2hub status) and the worker log: i2hub logs async (look for scan.storage_error or scanner_down).')
    if key == 'uploads:stalled':
        return ('Some uploads could not be scanned for three days', 'Those files are kept but not shown to readers. They are checked again automatically.',
                'Check the worker log: i2hub logs async (look for scan.storage_error or scanner_down).')
    if key == 'uploads:failed':
        return ('Some uploads were lost before the virus scan', 'Their authors must upload them again.',
                'Check the worker log: i2hub logs async (look for scan.file_gone), and that /srv/media is mounted.')
    if key == 'memory':
        return (f'Server memory is {pct}% used', 'The server may slow down or stop programs to free memory.',
                'Run "i2hub disk" (it also shows memory per part) to see what uses it.')
    return (msg, '', 'Run "sudo i2hub-alert status" on the server.')


items = []
for line in sys.stdin.read().splitlines():
    if line.strip():
        kind, level, key, msg = (line.split('|', 3) + ['', '', '', ''])[:4]
        title, means, todo = explain(key, msg)
        items.append(dict(kind=kind, level=level, key=key, msg=msg, title=title, means=means, todo=todo))

new = [i for i in items if i['kind'] == 'new']
still = [i for i in items if i['kind'] == 'still']
fixed = [i for i in items if i['kind'] == 'fixed']
first = (new or still or fixed or [dict(title='Alert test', level='ok')])[0]
if new or still:
    tag = 'URGENT' if any(i['level'] == 'critical' for i in new + still) else 'Warning'
    lead = first['title'] + (' (still)' if not new else '')
    more = len(new) + len(still) - 1
    subject = f'I2HUB {SITE} - {tag}: {lead}' + (f' (+{more} more)' if more > 0 else '')
elif fixed:
    subject = f'I2HUB {SITE} - Fixed: {first["title"]}' + (f' (+{len(fixed) - 1} more)' if len(fixed) > 1 else '')
else:
    subject = f'I2HUB {SITE} - Alert test: emails work'
if TEST:
    subject = '[TEST] ' + subject


def label(i):
    if i['kind'] == 'fixed':
        return 'FIXED'
    return ('URGENT' if i['level'] == 'critical' else 'WARNING') + (' - still not fixed' if i['kind'] == 'still' else '')


# ---- plain text
t = []
if TEST:
    t += ['This is a TEST sample. Nothing is wrong on the server.', '']
t += [f'I2HUB {SITE} server check, {WHEN}', '']
for i in items:
    t.append(f'{label(i)}: {i["title"]}')
    if i['kind'] == 'fixed':
        t.append('  Back to normal.')
    else:
        if i['means']:
            t.append(f'  What it means: {i["means"]}')
        t.append(f'  What to do:    {i["todo"]}')
    t.append(f'  (check: {i["msg"]})')
    t.append('')
if not items:
    t += ['If you can read this, server alerts reach you.', '']
t += ['How to look: ssh to the server, then "i2hub status", "i2hub logs <part>" or "sudo i2hub-alert status".',
      'You get one email when something breaks, one reminder a day while it lasts, and one when it is fixed.',
      f'Server: {HOST}']
text = '\n'.join(t)

# ---- HTML
COLORS = {'URGENT': ('#b42318', '#fef3f2'), 'WARNING': ('#b54708', '#fffaeb'), 'FIXED': ('#067647', '#ecfdf3')}
e = html.escape
cards = []
for i in items:
    lab = label(i)
    fg, bg = COLORS[lab.split(' ')[0]]
    rows = ''
    if i['kind'] != 'fixed':
        if i['means']:
            rows += f'<p style="margin:8px 0 0"><b>What it means:</b> {e(i["means"])}</p>'
        rows += f'<p style="margin:6px 0 0"><b>What to do:</b> {e(i["todo"])}</p>'
    else:
        rows += '<p style="margin:8px 0 0">Back to normal.</p>'
    cards.append(
        f'<div style="border:1px solid {fg}33;background:{bg};border-radius:10px;padding:14px 16px;margin:0 0 12px">'
        f'<div style="font-size:12px;font-weight:700;letter-spacing:.04em;color:{fg}">{e(lab)}</div>'
        f'<div style="font-size:17px;font-weight:700;color:#101828;margin-top:2px">{e(i["title"])}</div>'
        f'{rows}<p style="margin:8px 0 0;font-size:12px;color:#667085">Check: {e(i["msg"])}</p></div>')
banner = ('<div style="background:#eef4ff;color:#3538cd;border-radius:8px;padding:10px 14px;margin:0 0 14px;font-weight:600">'
          'TEST sample - nothing is wrong on the server.</div>') if TEST else ''
intro = '' if items else '<p>If you can read this, server alerts reach you.</p>'
html_body = (
    '<div style="font:15px/1.5 -apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#344054;max-width:640px">'
    f'{banner}<p style="margin:0 0 14px;color:#667085">I2HUB {e(SITE)} server check, {e(WHEN)}</p>'
    f'{"".join(cards)}{intro}'
    '<p style="font-size:13px;color:#667085;margin-top:18px">How to look: ssh to the server, then '
    '<code>i2hub status</code>, <code>i2hub logs &lt;part&gt;</code> or <code>sudo i2hub-alert status</code>.<br>'
    'You get one email when something breaks, one reminder a day while it lasts, and one when it is fixed.<br>'
    f'Server: {e(HOST)}</p></div>')

print(json.dumps({'subject': subject, 'text': text, 'html': html_body}))
