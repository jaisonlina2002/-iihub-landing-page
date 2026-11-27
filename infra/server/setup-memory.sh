#!/usr/bin/env bash
# Memory settings of the Hostinger server. Run once as root; safe to run again.
#
#   - vm.max_map_count 1048576: OpenSearch refuses to start below 262144
#     (Ubuntu 24.04 already ships 1048576; pinned so nothing lowers it).
#   - A 4 GB swap file (/swapfile) as a safety net: if RAM fills up, the server
#     slows down instead of killing a database. vm.swappiness 10 keeps the site
#     in RAM and uses swap only as a last resort. The CI runner gets its own
#     2 GB swap file (/swapfile-ci, setup-runner.sh) and may use only that
#     much swap, so CI can never push the site out of memory.
#   - The OpenSearch data folder on the database disk, owned by uid 1000 (the
#     user OpenSearch runs as inside its container).
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Run as root (sudo)." >&2; exit 1; }

cat > /etc/sysctl.d/90-i2hub.conf <<'EOF'
# OpenSearch needs at least 262144 memory maps (Ubuntu 24.04 already ships 1048576; pinned here)
vm.max_map_count = 1048576
# Use swap only as a last resort, so the site stays in RAM
vm.swappiness = 10
EOF
sysctl -q -p /etc/sysctl.d/90-i2hub.conf

if [[ ! -f /swapfile ]]; then
  fallocate -l 4G /swapfile; chmod 600 /swapfile; mkswap -q /swapfile
fi
swapon --show | grep -q '^/swapfile ' || swapon /swapfile
grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab

install -d -o 1000 -g 1000 -m 0750 /srv/i2hub/data/opensearch

sysctl vm.max_map_count vm.swappiness
swapon --show
free -h
