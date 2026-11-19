#!/usr/bin/env bash
# Staging VM access control (RBAC). Safe to re-run. Run as root:
#   sudo bash setup-vm-access.sh
#
# Roles (decided 19 Nov 2026):
#   Root         iihub.admin@gmail.com       emergency only (Google Cloud owner)
#   Super Admin  mdsarjun46                  sudo + docker: everything, logged
#   Sub-admin    aakash                      i2hub tool: status, logs, restart, migrations
#   Developer    aravinth, vaishnavi, vijay  i2hub tool: status, logs, disk
#
# Why: membership of the `docker` group is root on this machine (a container
# can mount the whole disk), and `adm` reads every system log. Developers and
# the Sub-admin leave both groups and get the `i2hub` tool instead: a fixed
# list of allowed actions per role, each one logged with the person's name.
# Nobody but the Super Admin can open a shell in a container, read .env, read
# /srv/media or the database.
#
# What this script does NOT do (done elsewhere):
#   - Aravinth's key on the shared iihub_admin account is managed by Google
#     (VM -> Edit -> SSH Keys): remove it there.
#   - The deploy key's GitHub secret: move it into the protected `staging`
#     environment.
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Run as root (sudo)." >&2; exit 1; }

SUPERADMINS=(mdsarjun46)
SUBADMINS=(aakash)
DEVELOPERS=(aravinth vaishnavi vijay)

echo "== 1. role groups"
for g in i2hub-superadmin i2hub-subadmin i2hub-dev; do
  getent group "$g" >/dev/null || groupadd --system "$g"
done

in_list() { local x="$1"; shift; for y in "$@"; do [[ "$x" == "$y" ]] && return 0; done; return 1; }

echo "== 2. people -> groups (only accounts that exist on this VM)"
for u in "${SUPERADMINS[@]}" "${SUBADMINS[@]}" "${DEVELOPERS[@]}"; do
  if ! getent passwd "$u" >/dev/null; then
    echo "   $u: no account on this VM yet (skipped)"
    continue
  fi
  # Leave every role group, then join the right one.
  for g in i2hub-superadmin i2hub-subadmin i2hub-dev; do gpasswd -d "$u" "$g" >/dev/null 2>&1 || true; done
  if in_list "$u" "${SUPERADMINS[@]}"; then
    usermod -aG i2hub-superadmin,docker,sudo "$u"
    echo "   $u: Super Admin (sudo, docker)"
  else
    # docker = root, adm = all system logs, sudo = root: none of them.
    for g in docker adm sudo google-sudoers; do gpasswd -d "$u" "$g" >/dev/null 2>&1 || true; done
    if in_list "$u" "${SUBADMINS[@]}"; then
      usermod -aG i2hub-subadmin "$u"; echo "   $u: Sub-admin (i2hub tool)"
    else
      usermod -aG i2hub-dev "$u"; echo "   $u: Developer (i2hub tool)"
    fi
  fi
done

echo "== 3. lock the unused 'ubuntu' account (password-less sudo, no keys)"
if getent passwd ubuntu >/dev/null; then
  usermod -L -e 1 ubuntu
  echo "   ubuntu: locked and expired"
fi

echo "== 4. install the i2hub tool"
cat > /usr/local/sbin/i2hub <<'TOOL'
#!/usr/bin/env bash
# i2hub - the allowed operations on the staging VM, by role.
#   i2hub status | logs <service> [lines] | disk | restart <service> | migrations | help
# Runs as root through sudo; the caller's role comes from their groups.
set -euo pipefail
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export PATH

if [[ $EUID -ne 0 ]]; then exec sudo /usr/local/sbin/i2hub "$@"; fi

caller="${SUDO_USER:-root}"
groups_of=" $(id -nG "$caller" 2>/dev/null) "
role=none
[[ "$groups_of" == *" i2hub-dev "* ]] && role=developer
[[ "$groups_of" == *" i2hub-subadmin "* ]] && role=subadmin
[[ "$groups_of" == *" i2hub-superadmin "* || "$caller" == root ]] && role=superadmin
[[ "$role" == none ]] && { echo "i2hub: you have no role on this VM." >&2; exit 1; }

cmd="${1:-help}"
logger -t i2hub -p auth.notice "user=$caller role=$role cmd=$*"

# Service names people type -> containers. Databases only for Sub-admin and up.
container_for() {
  case "$1" in
    api) echo i2hub-identity-access ;;
    web) echo i2hub-web ;;
    caddy) echo i2hub-caddy ;;
    processor) echo i2hub-media-processor ;;
    clamav) echo i2hub-clamav ;;
    postgres) [[ "$role" != developer ]] && echo i2hub-postgres ;;
    redis) [[ "$role" != developer ]] && echo i2hub-redis ;;
    mongo) [[ "$role" != developer ]] && echo i2hub-mongo ;;
  esac
}
need() { [[ " $* " == *" $role "* ]] || { echo "i2hub: '$cmd' is not allowed for your role ($role)." >&2; exit 1; }; }

case "$cmd" in
  status)
    docker ps -a --filter name=i2hub- --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}' ;;
  logs)
    svc="${2:-}"; lines="${3:-200}"
    c="$(container_for "$svc" || true)"
    [[ -n "$c" ]] || { echo "i2hub: logs <api|web|caddy|processor|clamav$([[ $role != developer ]] && echo '|postgres|redis|mongo')> [lines]" >&2; exit 1; }
    [[ "$lines" =~ ^[0-9]{1,7}$ ]] || { echo "i2hub: lines must be a number." >&2; exit 1; }
    max=500; [[ "$role" != developer ]] && max=5000
    (( lines > max )) && lines=$max
    docker logs --timestamps --tail "$lines" "$c" 2>&1 ;;
  disk)
    df -h / /srv/media; echo; free -h; echo
    docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}' ;;
  restart)
    need subadmin superadmin
    case "${2:-}" in api|web|caddy|processor|clamav) ;; *) echo "i2hub: restart <api|web|caddy|processor|clamav>" >&2; exit 1 ;; esac
    docker restart "$(container_for "$2")" ;;
  migrations)
    need subadmin superadmin
    docker exec i2hub-identity-access npx prisma migrate status 2>&1 | tail -20 ;;
  help|*)
    echo "i2hub (your role: $role)"
    echo "  i2hub status                 containers and their state"
    echo "  i2hub logs <service> [lines] api, web, caddy, processor, clamav$([[ $role != developer ]] && echo ', postgres, redis, mongo')"
    echo "  i2hub disk                   disk, memory, container usage"
    [[ "$role" != developer ]] && echo "  i2hub restart <service>      api, web, caddy, processor, clamav"
    [[ "$role" != developer ]] && echo "  i2hub migrations             database migration status"
    true ;;
esac
TOOL
chown root:root /usr/local/sbin/i2hub
chmod 0755 /usr/local/sbin/i2hub

echo "== 5. sudo: each role may run the i2hub tool (it checks the role itself), nothing else"
cat > /etc/sudoers.d/i2hub-roles <<'SUDO'
%i2hub-dev      ALL=(root) NOPASSWD: /usr/local/sbin/i2hub, /usr/local/sbin/i2hub *
%i2hub-subadmin ALL=(root) NOPASSWD: /usr/local/sbin/i2hub, /usr/local/sbin/i2hub *
SUDO
chmod 0440 /etc/sudoers.d/i2hub-roles
visudo -cf /etc/sudoers.d/i2hub-roles >/dev/null && echo "   sudoers rule valid"

echo "== 6. SSH: no tunnels for developers and the Sub-admin"
# Without this, anyone with SSH can forward a port to a service that listens
# only on the VM (Grafana on 127.0.0.1, the databases on the Docker network)
# and use it from their own laptop, past every rule above.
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
if sshd -t; then systemctl reload ssh 2>/dev/null || systemctl reload sshd; echo "   sshd reloaded"; else echo "   sshd config invalid - NOT reloaded" >&2; rm -f /etc/ssh/sshd_config.d/60-i2hub-roles.conf; fi

echo "== 7. home folders private (the deploy .env lives in iihub_admin's home)"
for h in /home/*; do chmod 0750 "$h"; done

echo "== done. Current access:"
getent group sudo google-sudoers docker adm i2hub-superadmin i2hub-subadmin i2hub-dev
