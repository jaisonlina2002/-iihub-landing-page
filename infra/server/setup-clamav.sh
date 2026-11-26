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
#   - clamd listens ONLY on a socket file, /srv/clamd/clamd.sock: no TCP port
#     at all (since 26 Nov 2026, media gap audit H3). The socket is mode 660,
#     group i2hub-scan (gid 10003). Only core and async mount /srv/clamd and
#     carry that group (group_add in infra/compose/docker-compose.hostinger.yml),
#     so no other container, the CI runner or the internet can use the scanner;
#   - limits that fit the upload limits (the backend streams each file with
#     INSTREAM; StreamMaxLength must be at least the largest upload, 50 MB
#     today) and at most 4 scans at once, so scanning cannot take every core
#     from the site;
#   - removes the old TCP 3310 set-up (the ufw rule and the CI-runner REJECT);
#   - clamd memory capped at 2 GB (it needs about 1.2 GB with signatures).
#
# Check: i2hub status; logs: i2hub logs clamav; alerts: i2hub-alert checks
# both services and the age of the signatures.
# Test: printf 'zPING\0' | nc -U -q1 /srv/clamd/clamd.sock   (answers PONG)
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Run as root." >&2; exit 1; }

OLD_SIGS=/srv/i2hub/data/clamav
SCAN_GID=10003

DEBIAN_FRONTEND=noninteractive apt-get install -y clamav-daemon clamav-freshclam

if [[ -f $OLD_SIGS/daily.cld || -f $OLD_SIGS/daily.cvd ]] && ! ls /var/lib/clamav/daily.c[lv]d >/dev/null 2>&1; then
  cp -a "$OLD_SIGS"/*.c[lv]d /var/lib/clamav/
  chown clamav:clamav /var/lib/clamav/*.c[lv]d
fi

# The socket's folder and group. clamav joins the group so clamd can give the
# socket to it. The folder is not writable by the group: a container can
# connect, but never replace or delete the socket.
getent group i2hub-scan >/dev/null || groupadd -g "$SCAN_GID" i2hub-scan
usermod -aG i2hub-scan clamav
install -d -o clamav -g i2hub-scan -m 750 /srv/clamd

# AppArmor confines clamd to its own paths: allow the socket folder.
aa=/etc/apparmor.d/local/usr.sbin.clamd
if [[ -f /etc/apparmor.d/usr.sbin.clamd ]] && ! grep -q '/srv/clamd/' "$aa" 2>/dev/null; then
  {
    echo '# i2hub: clamd socket for core and async (infra/server/setup-clamav.sh)'
    echo '/srv/clamd/ r,'
    echo '/srv/clamd/** rw,'
  } >> "$aa"
  apparmor_parser -r /etc/apparmor.d/usr.sbin.clamd
fi

conf=/etc/clamav/clamd.conf
[[ -f /root/clamd.conf.orig ]] || cp "$conf" /root/clamd.conf.orig
set_opt() {
  if grep -qE "^$1 " "$conf"; then sed -i -E "s|^$1 .*|$1 $2|" "$conf"; else echo "$1 $2" >> "$conf"; fi
}
set_opt LocalSocket /srv/clamd/clamd.sock
set_opt LocalSocketGroup i2hub-scan
set_opt LocalSocketMode 660
# No TCP listener: the socket file above is the only way in.
sed -i -E '/^(TCPSocket|TCPAddr) /d' "$conf"
# At most 4 scans at once on a 4-vCPU server (was 12).
set_opt MaxThreads 4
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

# The old TCP set-up goes with the TCP listener: the ufw rule for Docker
# networks and the REJECT that kept the CI runner off port 3310. The runner
# account is not in i2hub-scan, so it cannot open the socket either.
ufw delete allow from 172.16.0.0/12 to any port 3310 proto tcp >/dev/null 2>&1 || true
rules=/etc/ufw/before.rules
if grep -q i2hub-runner-no-clamd "$rules"; then
  cp "$rules" /root/before.rules.bak
  sed -i -e '/i2hub-runner-no-clamd/d' -e '/--dport 3310 -j REJECT/d' "$rules"
fi
ufw reload

# Ubuntu starts clamd by socket activation: systemd, not clamd, holds the
# listening sockets (clamav-daemon.socket). Its generator rewrites them from
# clamd.conf at daemon-reload above, but systemd keeps the OLD sockets (TCP
# 3310, the mode-666 clamd.ctl) open until the socket unit itself restarts.
# Restarting only clamav-daemon would leave port 3310 open and never create
# /srv/clamd/clamd.sock.
systemctl enable clamav-freshclam clamav-daemon clamav-daemon.socket
systemctl stop clamav-daemon clamav-daemon.socket
systemctl start clamav-daemon.socket
systemctl start clamav-freshclam clamav-daemon
echo "clamd: $(systemctl is-active clamav-daemon)  freshclam: $(systemctl is-active clamav-freshclam)"

# Prove it: nothing on 3310, and the socket answers (clamd loads its
# signatures in about a minute, so allow up to three).
if ss -ltn | grep -q ':3310 '; then echo "FAILED: something still listens on TCP 3310" >&2; exit 1; fi
for _ in $(seq 36); do
  [[ $(printf 'zPING\0' | nc -U -w 5 -q 1 /srv/clamd/clamd.sock 2>/dev/null | tr -d '\0') == PONG* ]] && { echo "clamd socket: PONG"; exit 0; }
  sleep 5
done
echo "FAILED: /srv/clamd/clamd.sock does not answer PING" >&2
exit 1
