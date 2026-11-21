#!/usr/bin/env bash
# Hostinger VPS access control. Safe to re-run. Run as root.
#   root            Super Admin   key only, everything
#   i2hub-subadmin  Sub-admin     i2hub tool: status, logs (incl. databases), disk, restart, migrations
#   i2hub-dev       Developer     i2hub tool: status, logs, disk
# The account names are also the role groups the tool checks.
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Run as root." >&2; exit 1; }

for u in i2hub-subadmin i2hub-dev; do
  getent passwd "$u" >/dev/null || { echo "missing account $u" >&2; exit 1; }
  for g in docker adm sudo lxd; do gpasswd -d "$u" "$g" >/dev/null 2>&1 || true; done
done

cat > /usr/local/sbin/i2hub <<'TOOL'
#!/usr/bin/env bash
# i2hub - allowed operations on the I2HUB server, by role.
#   i2hub status | logs <service> [lines] | disk | restart <service> | migrations | help
set -euo pipefail
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export PATH
if [[ $EUID -ne 0 ]]; then exec sudo /usr/local/sbin/i2hub "$@"; fi

caller="${SUDO_USER:-root}"
groups_of=" $(id -nG "$caller" 2>/dev/null) "
role=none
[[ "$groups_of" == *" i2hub-dev "* ]] && role=developer
[[ "$groups_of" == *" i2hub-subadmin "* ]] && role=subadmin
[[ "$caller" == root ]] && role=superadmin
[[ "$role" == none ]] && { echo "i2hub: you have no role on this server." >&2; exit 1; }

cmd="${1:-help}"
# SSH_CONNECTION is kept by sudo's env_keep below; the key used is in the sshd log.
logger -t i2hub -p auth.notice "user=$caller role=$role from=${SSH_CONNECTION:-local} cmd=$*"

# Service names people type -> containers. Databases only for Sub-admin and up.
container_for() {
  case "$1" in
    web|core|content|async|search|proxy|gateway|processor|nats) echo "i2hub-$1" ;;
    postgres|redis|mongo) [[ "$role" != developer ]] && echo "i2hub-$1" ;;
  esac
}
need() { [[ " $* " == *" $role "* ]] || { echo "i2hub: '$cmd' is not allowed for your role ($role)." >&2; exit 1; }; }
APPS="web|core|content|async|search|proxy|gateway|processor|nats|clamav"

case "$cmd" in
  status)
    docker ps -a --filter name=i2hub- --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}'
    echo; echo "clamav (on the server): $(systemctl is-active clamav-daemon), signatures: $(systemctl is-active clamav-freshclam)" ;;
  logs)
    svc="${2:-}"; lines="${3:-200}"
    [[ "$lines" =~ ^[0-9]{1,7}$ ]] || { echo "i2hub: lines must be a number." >&2; exit 1; }
    max=500; [[ "$role" != developer ]] && max=5000
    (( lines > max )) && lines=$max
    # The virus scanner runs on the server itself (setup-clamav.sh), not in Docker.
    if [[ "$svc" == clamav ]]; then
      journalctl -u clamav-daemon -u clamav-freshclam -n "$lines" --no-pager; exit 0
    fi
    c="$(container_for "$svc" || true)"
    [[ -n "$c" ]] || { echo "i2hub: logs <${APPS}$([[ $role != developer ]] && echo '|postgres|redis|mongo')> [lines]" >&2; exit 1; }
    docker logs --timestamps --tail "$lines" "$c" 2>&1 ;;
  disk)
    df -h / ; echo; du -sh /srv/i2hub/data/* /srv/media/i2hub 2>/dev/null; df -h /srv/media | tail -1; echo; free -h; echo
    docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}' ;;
  restart)
    need subadmin superadmin
    [[ "${2:-}" =~ ^(${APPS})$ ]] || { echo "i2hub: restart <${APPS}>" >&2; exit 1; }
    if [[ "$2" == clamav ]]; then systemctl restart clamav-daemon; else docker restart "i2hub-$2"; fi ;;
  migrations)
    need subadmin superadmin
    docker exec i2hub-core ./node_modules/.bin/prisma migrate status 2>&1 | tail -20 ;;
  help|*)
    echo "i2hub (your role: $role)"
    echo "  i2hub status                 containers and their state"
    echo "  i2hub logs <service> [lines] ${APPS//|/, }$([[ $role != developer ]] && echo ', postgres, redis, mongo')"
    echo "  i2hub disk                   disk, memory, container usage"
    [[ "$role" != developer ]] && echo "  i2hub restart <service>      ${APPS//|/, }"
    [[ "$role" != developer ]] && echo "  i2hub migrations             database migration status"
    true ;;
esac
TOOL
chown root:root /usr/local/sbin/i2hub
chmod 0755 /usr/local/sbin/i2hub

cat > /etc/sudoers.d/i2hub-roles <<'SUDO'
Defaults:%i2hub-dev,%i2hub-subadmin env_keep += "SSH_CONNECTION"
%i2hub-dev      ALL=(root) NOPASSWD: /usr/local/sbin/i2hub, /usr/local/sbin/i2hub *
%i2hub-subadmin ALL=(root) NOPASSWD: /usr/local/sbin/i2hub, /usr/local/sbin/i2hub *
SUDO
chmod 0440 /etc/sudoers.d/i2hub-roles
visudo -cf /etc/sudoers.d/i2hub-roles >/dev/null && echo "sudoers ok"

cat > /etc/ssh/sshd_config.d/60-i2hub-roles.conf <<'SSHD'
Match Group i2hub-dev,i2hub-subadmin
    AllowTcpForwarding no
    AllowStreamLocalForwarding no
    PermitTunnel no
    X11Forwarding no
    AllowAgentForwarding no
    PermitOpen none
SSHD
chmod 0644 /etc/ssh/sshd_config.d/60-i2hub-roles.conf
if sshd -t; then systemctl reload ssh; echo "sshd ok"; else rm -f /etc/ssh/sshd_config.d/60-i2hub-roles.conf; echo "sshd config invalid - removed" >&2; exit 1; fi

for h in /home/*; do chmod 0750 "$h"; done
echo "done"
