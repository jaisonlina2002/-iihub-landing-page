#!/usr/bin/env bash
# setup-clamav.sh - the virus scanner for uploads, installed on the server
# itself (not a container). Run once as root; safe to run again.
#
#   sudo bash infra/server/setup-clamav.sh
#
# What it does:
#   - installs clamav-daemon (clamd) and clamav-freshclam (signature updates,
#     every hour) from Ubuntu;
#   - copies signatures from the old container folder if present, so clamd
#     starts at once instead of waiting for the first download;
#   - clamd listens on TCP 3310 with limits that fit the upload limits (the
#     backend streams each file with INSTREAM; StreamMaxLength must be at
#     least the largest upload, 50 MB today);
#   - firewall: only Docker networks (172.16.0.0/12) may reach 3310; the
#     internet may not (ufw denies by default) and neither may the CI runner
#     account (a REJECT rule placed BEFORE ufw's loopback accept);
#   - clamd memory capped at 2 GB (it needs about 1.2 GB with signatures).
#
# The backend reaches it as host.docker.internal:3310 (extra_hosts in
# infra/compose/docker-compose.hostinger.yml). Check: i2hub status;
# logs: i2hub logs clamav; alerts: i2hub-alert checks both services and the
# age of the signatures.
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Run as root." >&2; exit 1; }

RUNNER_USER=${RUNNER_USER:-runner}
OLD_SIGS=/srv/i2hub/data/clamav

DEBIAN_FRONTEND=noninteractive apt-get install -y clamav-daemon clamav-freshclam

if [[ -f $OLD_SIGS/daily.cld || -f $OLD_SIGS/daily.cvd ]] && ! ls /var/lib/clamav/daily.c[lv]d >/dev/null 2>&1; then
  cp -a "$OLD_SIGS"/*.c[lv]d /var/lib/clamav/
  chown clamav:clamav /var/lib/clamav/*.c[lv]d
fi

conf=/etc/clamav/clamd.conf
[[ -f /root/clamd.conf.orig ]] || cp "$conf" /root/clamd.conf.orig
set_opt() {
  if grep -qE "^$1 " "$conf"; then sed -i -E "s|^$1 .*|$1 $2|" "$conf"; else echo "$1 $2" >> "$conf"; fi
}
set_opt TCPSocket 3310
set_opt TCPAddr 0.0.0.0
set_opt StreamMaxLength 100M
set_opt MaxFileSize 100M
set_opt MaxScanSize 400M
# Reload a new virus list in place instead of holding two copies in memory
# (~1.2 GB instead of ~2.4 GB at each update). Scans pause for about a minute
# during the reload; uploads are scanned in the background with retries.
set_opt ConcurrentDatabaseReload no

install -d /etc/systemd/system/clamav-daemon.service.d
printf '[Service]\nMemoryMax=2G\n' > /etc/systemd/system/clamav-daemon.service.d/50-i2hub.conf
systemctl daemon-reload

# Docker networks only. TCPAddr 0.0.0.0 is safe because ufw drops everything
# else arriving from outside.
ufw allow from 172.16.0.0/12 to any port 3310 proto tcp comment 'clamd: docker networks only'

# The runner's jobs run on this server too; they must not use the scanner.
# ufw accepts all loopback traffic early in ufw-before-output, so the REJECT
# has to sit above that line.
rules=/etc/ufw/before.rules
uid=$(id -u "$RUNNER_USER" 2>/dev/null || true)
if [[ -n $uid ]] && ! grep -q i2hub-runner-no-clamd "$rules"; then
  cp "$rules" /root/before.rules.bak
  sed -i "/^-A ufw-before-output -o lo -j ACCEPT/i # i2hub-runner-no-clamd: the CI account may not use the server virus scanner\n-A ufw-before-output -m owner --uid-owner $uid -p tcp --dport 3310 -j REJECT" "$rules"
fi
ufw reload

systemctl enable --now clamav-freshclam clamav-daemon
systemctl restart clamav-daemon
echo "clamd: $(systemctl is-active clamav-daemon)  freshclam: $(systemctl is-active clamav-freshclam)"
echo "clamd loads its signatures in about a minute; test: echo PING | nc -q1 127.0.0.1 3310"
