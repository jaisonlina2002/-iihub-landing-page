#!/usr/bin/env bash
# One-time (and safe to re-run) setup of the staging media disk, /srv/media.
# Design: docs/architecture/media/02-storage-infrastructure-cost.md §3.
#
# Run on the staging VM as root BEFORE deploying an API image that runs as
# uid 10001:
#   sudo bash deploy/staging/setup-media-disk.sh
#
# What it does:
#   1. creates the service accounts  i2hub-media (uid/gid 10001, the API)
#                                     i2hub-web   (gid 10002, the media host)
#   2. creates the documented folder layout with its owners and modes
#   3. hands existing files on the disk to i2hub-media and removes world access
#   4. makes sure the disk is mounted nodev,nosuid,noexec
#   5. prints the snapshot-schedule commands (it does not run gcloud)
#
# It never deletes or moves a file.
set -euo pipefail

MEDIA_ROOT="${MEDIA_ROOT:-/srv/media}"
MEDIA_UID=10001
WEB_GID=10002

if [[ $EUID -ne 0 ]]; then
  echo "Run as root (sudo)." >&2
  exit 1
fi
if ! mountpoint -q "$MEDIA_ROOT"; then
  echo "$MEDIA_ROOT is not a mount point. Mount the media disk first." >&2
  exit 1
fi

echo "== 1. service accounts"
getent group i2hub-media >/dev/null || groupadd --system --gid "$MEDIA_UID" i2hub-media
getent passwd i2hub-media >/dev/null || useradd --system --uid "$MEDIA_UID" --gid "$MEDIA_UID" \
  --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin i2hub-media
getent group i2hub-web >/dev/null || groupadd --system --gid "$WEB_GID" i2hub-web

echo "== 2. existing files -> i2hub-media, no world access"
chown -R "$MEDIA_UID:$MEDIA_UID" "$MEDIA_ROOT"
chmod -R o-rwx "$MEDIA_ROOT"

echo "== 3. layout (one folder per kind of upload)"
image_folders=(profile-photos profile-covers org-logos org-covers institution-logos institution-covers post-images)
private_dirs=(ingest ingest/incoming ingest/quarantine evidence tmp post-documents resumes
  # areas used by the older post-attachment storage until it moves to this layout
  incoming quarantine clean infected)
for dir in "${private_dirs[@]}"; do
  install -d -o "$MEDIA_UID" -g "$MEDIA_UID" -m 0700 "$MEDIA_ROOT/$dir"
done
for folder in "${image_folders[@]}"; do
  # the folder: owner-only, but the media host may pass through to display/
  install -d -o "$MEDIA_UID" -g "$WEB_GID" -m 0710 "$MEDIA_ROOT/$folder"
  # original/: the private master, owner only
  install -d -o "$MEDIA_UID" -g "$MEDIA_UID" -m 0700 "$MEDIA_ROOT/$folder/original"
  # display/: setgid, new files inherit the i2hub-web group (read-only for Caddy)
  install -d -o "$MEDIA_UID" -g "$WEB_GID" -m 2750 "$MEDIA_ROOT/$folder/display"
  chown -R "$MEDIA_UID:$WEB_GID" "$MEDIA_ROOT/$folder/display"
  find "$MEDIA_ROOT/$folder/display" -type d -exec chmod 2750 {} +
  find "$MEDIA_ROOT/$folder/display" -type f -exec chmod 0640 {} +
done
install -d -o "$MEDIA_UID" -g "$WEB_GID" -m 2750 "$MEDIA_ROOT/link-previews"
# The earlier layout's empty public/ and private/ folders are no longer used.
rmdir "$MEDIA_ROOT/public/v" "$MEDIA_ROOT/public" "$MEDIA_ROOT/private/masters" "$MEDIA_ROOT/private/documents" "$MEDIA_ROOT/private" 2>/dev/null || true
# The root only lets the two accounts pass through; nobody can list it.
chown root:root "$MEDIA_ROOT"
chmod 0711 "$MEDIA_ROOT"

echo "== 4. mount options"
if ! findmnt -no OPTIONS "$MEDIA_ROOT" | grep -q noexec; then
  line=$(grep -E "[[:space:]]$MEDIA_ROOT[[:space:]]" /etc/fstab || true)
  if [[ -z "$line" ]]; then
    echo "No /etc/fstab entry for $MEDIA_ROOT; add nodev,nosuid,noexec to it by hand." >&2
  else
    cp /etc/fstab "/etc/fstab.bak.$(date +%Y%m%d%H%M%S)"
    awk -v mp="$MEDIA_ROOT" '$2 == mp && $4 !~ /noexec/ { $4 = $4 ",nodev,nosuid,noexec" } { print }' \
      /etc/fstab > /etc/fstab.new && mv /etc/fstab.new /etc/fstab
  fi
  mount -o remount,nodev,nosuid,noexec "$MEDIA_ROOT"
fi
findmnt "$MEDIA_ROOT"

echo "== done. Check:"
ls -la "$MEDIA_ROOT"
df -h "$MEDIA_ROOT"

cat <<'EOS'

== 5. Snapshots (run from a machine with gcloud, once):

  # A disk takes one snapshot schedule, so it is hourly with 30-day retention
  # (snapshots are incremental: the cost is the changed data, not 720 copies).
  gcloud compute resource-policies create snapshot-schedule i2hub-media-hourly \
    --region=asia-south1 --hourly-schedule=1 --start-time=00:00 \
    --max-retention-days=30 --storage-location=asia-south2 --on-source-disk-delete=keep-auto-snapshots
  gcloud compute disks add-resource-policies <MEDIA_DISK_NAME> --zone=asia-south1-a \
    --resource-policies=i2hub-media-hourly

Then add MEDIA_KEK to ~/i2hub-staging/.env (openssl rand -base64 32), and a DNS
record for MEDIA_HOST (default media.staging.i2hub.in) pointing at the VM.
EOS
