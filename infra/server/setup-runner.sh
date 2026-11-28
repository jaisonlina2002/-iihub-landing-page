#!/usr/bin/env bash
# I2HUB self-hosted GitHub Actions runner. Safe to re-run. Run as root on
# Ubuntu 24.04 with Docker CE installed (docker-ce-rootless-extras included).
#
#   sudo bash setup-runner.sh                 prepare everything
#   then register once (needs a token from GitHub, valid 1 hour):
#   sudo -u runner /srv/runner/actions-runner/config.sh --unattended \
#     --url https://github.com/Indian-Innovators-Hub/IIHub_Project \
#     --token <TOKEN> --name "$(hostname)-i2hub" --labels i2hub \
#     --work /srv/runner/work --replace
#   sudo bash setup-runner.sh start
#
# What it builds, and why each part keeps CI away from the site:
#   - account `runner`: no password, no sudo, not in the docker group.
#   - its OWN rootless Docker (data in /srv/runner/docker): it cannot see,
#     stop or reuse the site's containers.
#   - /srv/runner is a 38 GB file used as a LIMIT, not a reservation: it takes
#     space only for what CI has stored and gives it back as soon as CI deletes
#     it (mount option discard). CI can fill only that, never the disk.
#   - CPU 2 / memory 7 GB / swap 2 GB for everything the account starts: a
#     ceiling, not a reservation. The swap is its own 2 GB file
#     (/swapfile-ci, on the main disk, never inside the CI area: swap on a
#     loop-mounted file can hang the server), so CI never uses the site's 4 GB
#     /swapfile budget. 38 GB area + 2 GB swap = the 40 GB CI disk budget
#     (changed 24 Nov 2026; an existing 40 GB area is not shrunk by this
#     script). The account's Docker engine runs only while a
#     job runs (started by the job-start hook, stopped by the job-end hook);
#     between jobs only the GitHub listener (~150 MB) waits for work.
#   - firewall: the account cannot reach Docker or private networks, where the
#     site's databases and API listen.
#   - before and after every job, what it stored is deleted: containers,
#     volumes, networks, build cache, checkout and every image except the
#     public base images in KEEP_IMAGES. Kept between jobs (26 Nov 2026; the
#     23 Nov "keep nothing" rule cost ~2.5 min per run in downloads): those
#     images (~2.6 GB) and the tool folder $AREA/toolcache (Node, gitleaks).
#     Both hold only public downloads, never test data or personal data.
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Run as root." >&2; exit 1; }

RUNNER_USER=runner
AREA_IMG=/var/lib/i2hub-runner.img
AREA=/srv/runner
AREA_SIZE=38G
# 3.5 of 4 CPUs at half the site's CPU/IO priority (CPUWeight/IOWeight 50):
# under contention the staging containers get CPU first. 10 GB: the site
# itself uses ~1.5 GB since OpenSearch was removed (2026-11-28).
CPU_QUOTA=350%
MEM_MAX=10G
# The only images kept between jobs: the public base images CI starts on every
# run (test databases, gateway check). Everything else, including the app
# images a deploy builds, is deleted after each job. Keep in step with the
# images in .github/workflows/ci.yml and the gateway image in docker-compose.yml.
KEEP_IMAGES="postgres:16-alpine redis:7-alpine mongo:7 node:22-alpine apache/apisix:3.20.0-debian curlimages/curl:8.11.1"
SWAP_MAX=2G
CI_SWAP=/swapfile-ci

if [[ "${1:-}" == "start" ]]; then
  U=$(id -u "$RUNNER_USER")
  sudo -u "$RUNNER_USER" XDG_RUNTIME_DIR=/run/user/$U DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/$U/bus \
    systemctl --user enable --now actions-runner.service
  sudo -u "$RUNNER_USER" XDG_RUNTIME_DIR=/run/user/$U DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/$U/bus \
    systemctl --user --no-pager status actions-runner.service | head -5
  exit 0
fi

export DEBIAN_FRONTEND=noninteractive
# postgresql-client: the backend tests call psql, as GitHub-hosted machines provide it.
apt-get install -y -qq uidmap slirp4netns dbus-user-session curl python3 postgresql-client >/dev/null
# Chromium's libraries for the Playwright staging smoke (playwright-smoke.yml);
# Playwright downloads the browser itself per run, without root.
apt-get install -y -qq --no-install-recommends libnss3 libnspr4 libatk1.0-0t64 libatk-bridge2.0-0t64 \
  libcups2t64 libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libpango-1.0-0 \
  libcairo2 libasound2t64 libatspi2.0-0t64 libxshmfence1 fonts-liberation fonts-noto-color-emoji >/dev/null

echo "== account"
id "$RUNNER_USER" >/dev/null 2>&1 || adduser --disabled-password --gecos "" "$RUNNER_USER" >/dev/null
passwd -l "$RUNNER_USER" >/dev/null
for g in docker sudo adm users lxd; do gpasswd -d "$RUNNER_USER" "$g" >/dev/null 2>&1 || true; done
chmod 750 "/home/$RUNNER_USER"
grep -q "^$RUNNER_USER:" /etc/subuid || usermod --add-subuids 200000-265535 --add-subgids 200000-265535 "$RUNNER_USER"
U=$(id -u "$RUNNER_USER")

echo "== CI area $AREA (at most $AREA_SIZE, uses only what is stored)"
if [[ ! -f $AREA_IMG ]]; then
  truncate -s "$AREA_SIZE" "$AREA_IMG"; chmod 600 "$AREA_IMG"; mkfs.ext4 -q -F -L i2hub-runner "$AREA_IMG"
fi
install -d -m 750 "$AREA"
OPTS=loop,nodev,nosuid,discard
if grep -q "^$AREA_IMG " /etc/fstab; then
  sed -i "s#^$AREA_IMG $AREA ext4 [^ ]*#$AREA_IMG $AREA ext4 $OPTS#" /etc/fstab
else
  echo "$AREA_IMG $AREA ext4 $OPTS 0 2" >> /etc/fstab
fi
if mountpoint -q "$AREA"; then mount -o remount,discard "$AREA"; else mount "$AREA"; fi
fstrim "$AREA" || true   # give back what earlier jobs left allocated
chown "$RUNNER_USER:$RUNNER_USER" "$AREA"; chmod 750 "$AREA"
install -d -o "$RUNNER_USER" -g "$RUNNER_USER" -m 700 "$AREA/docker" "$AREA/work"
install -d -o "$RUNNER_USER" -g "$RUNNER_USER" -m 750 "$AREA/hooks" "$AREA/actions-runner"
# Node, gitleaks and Trivy downloads live here and survive between jobs, so
# setup-node does not re-download Node (~21-30 s) on every run.
install -d -o "$RUNNER_USER" -g "$RUNNER_USER" -m 750 "$AREA/toolcache"

echo "== CI swap file $CI_SWAP ($SWAP_MAX, lower priority than /swapfile)"
if [[ ! -f $CI_SWAP ]]; then
  fallocate -l "$SWAP_MAX" "$CI_SWAP"; chmod 600 "$CI_SWAP"; mkswap -L i2hub-ci-swap "$CI_SWAP" >/dev/null
fi
swapon --show=NAME | grep -qx "$CI_SWAP" || swapon "$CI_SWAP"
grep -q "^$CI_SWAP " /etc/fstab || echo "$CI_SWAP none swap sw 0 0" >> /etc/fstab

echo "== CPU and memory limits"
install -d "/etc/systemd/system/user-$U.slice.d"
cat > "/etc/systemd/system/user-$U.slice.d/50-i2hub-limits.conf" <<EOF
[Slice]
CPUQuota=$CPU_QUOTA
CPUWeight=50
IOWeight=50
MemoryMax=$MEM_MAX
MemorySwapMax=$SWAP_MAX
TasksMax=4096
EOF
install -d /etc/systemd/system/user@.service.d
cat > /etc/systemd/system/user@.service.d/delegate.conf <<EOF
[Service]
Delegate=cpu cpuset io memory pids
EOF
systemctl daemon-reload
loginctl enable-linger "$RUNNER_USER"
sleep 2

echo "== rootless Docker for $RUNNER_USER"
cat > /etc/apparmor.d/usr.bin.rootlesskit <<EOF
abi <abi/4.0>,
include <tunables/global>

/usr/bin/rootlesskit flags=(unconfined) {
  userns,
  include if exists <local/usr.bin.rootlesskit>
}
EOF
systemctl reload apparmor.service || systemctl restart apparmor.service
install -d -o "$RUNNER_USER" -g "$RUNNER_USER" -m 700 "/home/$RUNNER_USER/.config" "/home/$RUNNER_USER/.config/docker"
cat > "/home/$RUNNER_USER/.config/docker/daemon.json" <<EOF
{
  "data-root": "$AREA/docker",
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "2" }
}
EOF
chown -R "$RUNNER_USER:$RUNNER_USER" "/home/$RUNNER_USER/.config"
R="sudo -u $RUNNER_USER XDG_RUNTIME_DIR=/run/user/$U DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/$U/bus"
$R dockerd-rootless-setuptool.sh install >/dev/null
$R DOCKER_HOST=unix:///run/user/$U/docker.sock docker info --format "rootless docker: root={{.DockerRootDir}}"

echo "== firewall: $RUNNER_USER cannot reach Docker or private networks"
F=/etc/ufw/before.rules
if ! grep -q "i2hub-runner-isolation" "$F"; then
  cp -p "$F" "/root/before.rules.$(date +%s).bak"
  python3 - "$F" "$U" <<'P'
import sys
p, uid = sys.argv[1], sys.argv[2]
s = open(p).read()
rules = f"""# i2hub-runner-isolation: the CI account (uid {uid}) may not reach Docker/private networks
-A ufw-before-output -m owner --uid-owner {uid} -d 172.16.0.0/12 -j REJECT
-A ufw-before-output -m owner --uid-owner {uid} -d 192.168.0.0/16 -j REJECT
-A ufw-before-output -m owner --uid-owner {uid} -d 10.0.0.0/8 -j REJECT
"""
i = s.rindex("COMMIT")
open(p, "w").write(s[:i] + rules + "\n" + s[i:])
P
fi
ufw reload >/dev/null

echo "== GitHub runner program"
D="$AREA/actions-runner"
if [[ ! -x $D/run.sh ]]; then
  J=$(curl -fsSL https://api.github.com/repos/actions/runner/releases/latest)
  V=$(printf '%s' "$J" | python3 -c 'import json,sys; print(json.load(sys.stdin)["tag_name"].lstrip("v"))')
  SUM=$(printf '%s' "$J" | python3 -c 'import json,sys,re; m=re.search(r"BEGIN SHA linux-x64 -->\s*([0-9a-f]{64})", json.load(sys.stdin)["body"]); print(m.group(1) if m else "")')
  [[ -n $SUM ]] || { echo "No checksum in the release notes; stopping." >&2; exit 1; }
  T=$(mktemp -d); curl -fsSL -o "$T/runner.tgz" "https://github.com/actions/runner/releases/download/v$V/actions-runner-linux-x64-$V.tar.gz"
  [[ $(sha256sum "$T/runner.tgz" | cut -c1-64) == "$SUM" ]] || { echo "Checksum mismatch; stopping." >&2; rm -rf "$T"; exit 1; }
  sudo -u "$RUNNER_USER" tar -xzf "$T/runner.tgz" -C "$D"; rm -rf "$T"
  "$D/bin/installdependencies.sh" >/dev/null
  echo "runner $V installed (checksum OK)"
fi

echo "== job hooks: Docker on for the job, clean-up, Docker off after"
cat > "$AREA/hooks/clean.sh" <<EOF
#!/usr/bin/env bash
# Deletes what a job created, before and after every job. Only this account's
# own Docker; the site's containers are never touched.
#   - containers, networks, volumes; the build cache is trimmed to 4 GB.
#   - the small set of pre-pulled base images is KEPT (postgres, redis, mongo,
#     node, apisix, curl) so a run does not spend ~19 s pulling them again.
#   - the Node/tool cache in $AREA/toolcache is KEPT (Runner.TOOL_CACHE).
#   - "clean.sh end" (after the job only): the job's checkout. _temp stays:
#     it holds the step summaries (GITHUB_STEP_SUMMARY), which the runner
#     uploads only after this hook, and the runner empties it itself at the
#     start of every job.
export DOCKER_HOST=unix:///run/user/$U/docker.sock
docker ps -aq | xargs -r docker rm -f >/dev/null 2>&1 || true
docker network prune -f >/dev/null 2>&1 || true
docker volume prune -f >/dev/null 2>&1 || true
# Every image that is not on the keep list goes (app builds, anything a job pulled).
docker images --format '{{.Repository}}:{{.Tag}} {{.ID}}' | while read -r ref id; do
  case " $KEEP_IMAGES " in *" \$ref "*) ;; *) docker rmi -f "\$id" >/dev/null 2>&1 || true ;; esac
done
docker image prune -f >/dev/null 2>&1 || true
# Keep the newest 4 GB of build cache: the CI container check and deploy builds
# reuse its layers (a cold backend image build is ~60-90 s).
docker builder prune -f --max-used-space 4gb >/dev/null 2>&1 || true
if [ "\${1:-}" = end ]; then
  cd / && find $AREA/work -mindepth 1 -maxdepth 1 ! -name '_PipelineMapping' ! -name '_temp' -exec rm -rf {} + 2>/dev/null || true
fi
EOF
cat > "$AREA/hooks/job-start.sh" <<EOF
#!/usr/bin/env bash
# Job starting: start this account's Docker engine (off between jobs), wait
# until it answers, then clean up whatever an aborted job may have left.
export XDG_RUNTIME_DIR=/run/user/$U DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/$U/bus
systemctl --user start docker.service
for i in \$(seq 1 60); do DOCKER_HOST=unix:///run/user/$U/docker.sock docker info >/dev/null 2>&1 && break; sleep 1; done
$AREA/hooks/clean.sh
echo "runner: Docker started, clean"
EOF
cat > "$AREA/hooks/job-end.sh" <<EOF
#!/usr/bin/env bash
# Job finished: delete everything it stored, then stop the Docker engine so
# it holds no memory until the next job.
export XDG_RUNTIME_DIR=/run/user/$U DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/$U/bus
$AREA/hooks/clean.sh end
systemctl --user stop docker.service
echo "runner: clean, Docker stopped"
EOF
chown "$RUNNER_USER:$RUNNER_USER" "$AREA/hooks/"*.sh; chmod 750 "$AREA/hooks/"*.sh
cat > "$D/.env" <<EOF
DOCKER_HOST=unix:///run/user/$U/docker.sock
RUNNER_TOOL_CACHE=$AREA/toolcache
ACTIONS_RUNNER_HOOK_JOB_STARTED=$AREA/hooks/job-start.sh
ACTIONS_RUNNER_HOOK_JOB_COMPLETED=$AREA/hooks/job-end.sh
EOF
chown "$RUNNER_USER:$RUNNER_USER" "$D/.env"

echo "== base images (pulled once, then kept between jobs)"
$R systemctl --user start docker.service
for i in $(seq 1 60); do $R docker info >/dev/null 2>&1 && break; sleep 1; done
for image in $KEEP_IMAGES; do
  $R docker pull "$image" >/dev/null
done
$R systemctl --user stop docker.service

echo "== service (inside the account's limits)"
install -d -o "$RUNNER_USER" -g "$RUNNER_USER" "/home/$RUNNER_USER/.config/systemd/user"
cat > "/home/$RUNNER_USER/.config/systemd/user/actions-runner.service" <<EOF
[Unit]
Description=GitHub Actions runner (i2hub, self-hosted)
# Docker is NOT started with the runner: the job hooks start it for a job and
# stop it afterwards.

[Service]
WorkingDirectory=$D
ExecStart=$D/run.sh
Restart=always
RestartSec=10
# The whole group: with KillMode=process a restart left the old listener
# running beside the new one (21 Nov 2026).
KillMode=control-group
KillSignal=SIGTERM
TimeoutStopSec=5min

[Install]
WantedBy=default.target
EOF
chown "$RUNNER_USER:$RUNNER_USER" "/home/$RUNNER_USER/.config/systemd/user/actions-runner.service"
$R systemctl --user daemon-reload
$R systemctl --user disable docker.service >/dev/null 2>&1 || true
echo "done. Register the runner (see the top of this file), then: sudo bash $0 start"
