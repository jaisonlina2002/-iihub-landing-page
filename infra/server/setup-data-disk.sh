#!/usr/bin/env bash
# The data disk on the Hostinger server: every database's files (Postgres,
# Mongo, Redis, NATS) and Caddy's certificates, outside the containers and on
# a disk of their own that can grow while in use.
#
# Hostinger sells no second disk for a VPS, so it is a disk FILE on the main
# disk (/var/lib/i2hub-data.img, ext4) mounted at /srv/i2hub/data with
# nodev,nosuid,noexec - the same approach as the media disk. Its full size is
# reserved (fallocate), so the databases always have that space, and nothing
# else on the server (logs, images, CI) can fill it.
#
#   sudo bash setup-data-disk.sh move [40G]   one time: create the disk and move
#                                             /srv/i2hub/data onto it (stops the
#                                             site for a few minutes; the old
#                                             folder is kept as .../data.old-<date>)
#   sudo bash setup-data-disk.sh grow 80G     make it bigger, while in use
#   sudo bash setup-data-disk.sh status       size, use, mount options
set -euo pipefail
DATA=/srv/i2hub/data
IMG=/var/lib/i2hub-data.img
STAGING=/srv/i2hub/config/staging
C="docker compose --env-file $STAGING/.env --env-file $STAGING/images.env -f $STAGING/docker-compose.hostinger.yml"

[[ $EUID -eq 0 ]] || { echo "Run as root (sudo)." >&2; exit 1; }
loopdev() { losetup -j "$IMG" | cut -d: -f1 | head -1; }
status() { findmnt -no SOURCE,OPTIONS "$DATA" || echo "$DATA is not a separate disk"; df -h "$DATA" | tail -1; }

case "${1:-}" in
status)
  status ;;

grow)
  new="${2:?Give the new size, for example: grow 80G}"
  mountpoint -q "$DATA" || { echo "$DATA is not on the data disk yet (run: move)." >&2; exit 1; }
  cur=$(stat -c %s "$IMG"); want=$(numfmt --from=iec "${new%B}")
  (( want > cur )) || { echo "New size must be bigger than $(numfmt --to=iec "$cur")." >&2; exit 1; }
  avail=$(( $(df --output=avail -B1 /var/lib | tail -1) ))
  (( want - cur < avail - 10*1024*1024*1024 )) || { echo "Not enough free space on the main disk (keeps 10G free)." >&2; exit 1; }
  fallocate -l "$want" "$IMG"
  dev=$(loopdev); losetup -c "$dev"; resize2fs "$dev" >/dev/null
  status ;;

move)
  SIZE="${2:-40G}"
  mountpoint -q "$DATA" && { echo "$DATA is already on the data disk."; status; exit 0; }
  used=$(du -sb "$DATA" | cut -f1); want=$(numfmt --from=iec "$SIZE")
  (( want > used * 2 )) || { echo "$SIZE is too small for $(numfmt --to=iec "$used") of data." >&2; exit 1; }
  NEW=/mnt/i2hub-data-new

  echo "== 1. disk file $IMG ($SIZE), reserved"
  if [[ ! -f $IMG ]]; then
    fallocate -l "$SIZE" "$IMG"; chmod 600 "$IMG"
    mkfs.ext4 -q -F -L i2hub-data -m 0 "$IMG"
  fi
  install -d -m 0700 "$NEW"
  mountpoint -q "$NEW" || mount -o loop,nodev,nosuid,noexec "$IMG" "$NEW"
  rm -rf "$NEW/lost+found"

  echo "== 2. stopping the site (alerts paused)"
  systemctl stop i2hub-alert.timer 2>/dev/null || true
  mongo_cfg=$(docker inspect i2hub-mongo --format '{{range .Mounts}}{{if eq .Destination "/data/configdb"}}{{.Source}}{{end}}{{end}}' 2>/dev/null || true)
  $C stop
  started=$(date +%s)

  echo "== 3. copying (owners, permissions and links kept)"
  cp -a "$DATA/." "$NEW/"
  # Mongo's small config folder lived in an anonymous Docker volume; it joins the rest.
  if [[ -n $mongo_cfg && -d $mongo_cfg && ! -d $NEW/mongo-config ]]; then
    cp -a "$mongo_cfg" "$NEW/mongo-config"
  fi
  install -d -o 999 -g 999 -m 0700 "$NEW/mongo-config"
  diff -rq --no-dereference "$DATA" "$NEW" | grep -v "^Only in $NEW" && { echo "Copy differs; nothing switched, starting the site again." >&2; umount "$NEW"; $C start; systemctl start i2hub-alert.timer; exit 1; } || true

  echo "== 4. switching $DATA to the data disk"
  umount "$NEW"; rmdir "$NEW"
  old="$DATA.old-$(date +%Y%m%d-%H%M)"
  mv "$DATA" "$old"
  install -d -m 0711 "$DATA"
  grep -q "^$IMG " /etc/fstab || echo "$IMG $DATA ext4 loop,nodev,nosuid,noexec,X-fstrim.notrim 0 2" >> /etc/fstab
  systemctl daemon-reload
  mount "$DATA"

  echo "== 5. starting the site"
  $C up -d --remove-orphans
  systemctl start i2hub-alert.timer 2>/dev/null || true
  echo "Site was stopped for $(( $(date +%s) - started )) s."
  echo "Old copy kept at $old - delete it once everything is confirmed: rm -rf $old"
  status ;;

*)
  sed -n '2,19p' "$0"; exit 1 ;;
esac
