#!/usr/bin/env bash
# The media disk on the Hostinger server: the same layout, accounts, owners and
# mount options as the Google Cloud media disk (old-gcp-vm/setup-media-disk.sh),
# at the same path, /srv/media.
#
# Hostinger sells no second disk for a VPS, so the media disk is a disk FILE on
# the main disk (/var/lib/i2hub-media.img, ext4), mounted at /srv/media with
# nodev,nosuid,noexec. Uploads can fill only that file, never the system disk.
# Its full size is reserved on the main disk (fallocate), so the space is
# always there for uploads.
#
#   sudo bash setup-media-disk.sh            create (default 50G) and lay out; safe to re-run
#   sudo bash setup-media-disk.sh 80G        same, with another size for a NEW disk
#   sudo bash setup-media-disk.sh grow 100G  make the disk bigger, while it is in use
#
# It never deletes or moves a file.
set -euo pipefail

MEDIA_ROOT=/srv/media
IMG=/var/lib/i2hub-media.img
MEDIA_UID=10001
WEB_GID=10002

[[ $EUID -eq 0 ]] || { echo "Run as root (sudo)." >&2; exit 1; }

loopdev() { losetup -j "$IMG" | cut -d: -f1 | head -1; }

if [[ "${1:-}" == "grow" ]]; then
  new="${2:?Give the new size, for example: grow 100G}"
  mountpoint -q "$MEDIA_ROOT" || { echo "$MEDIA_ROOT is not mounted." >&2; exit 1; }
  cur=$(stat -c %s "$IMG")
  want=$(numfmt --from=iec "${new%B}")
  (( want > cur )) || { echo "New size must be bigger than $(numfmt --to=iec "$cur")." >&2; exit 1; }
  avail=$(( $(df --output=avail -B1 /var/lib | tail -1) ))
  (( want - cur < avail - 10*1024*1024*1024 )) || { echo "Not enough free space on the main disk (keeps 10G free)." >&2; exit 1; }
  fallocate -l "$want" "$IMG"
  dev=$(loopdev); losetup -c "$dev"; resize2fs "$dev" >/dev/null
  df -h "$MEDIA_ROOT"
  exit 0
fi

SIZE="${1:-50G}"

echo "== disk file $IMG ($SIZE) at $MEDIA_ROOT"
if [[ ! -f $IMG ]]; then
  fallocate -l "$SIZE" "$IMG"
  chmod 600 "$IMG"
  mkfs.ext4 -q -F -L i2hub-media -m 0 "$IMG"
fi
install -d -m 0711 "$MEDIA_ROOT"
# X-fstrim.notrim: the weekly fstrim must not hand the reserved space back, so
# the full size stays guaranteed for uploads.
grep -q "^$IMG " /etc/fstab || echo "$IMG $MEDIA_ROOT ext4 loop,nodev,nosuid,noexec,X-fstrim.notrim 0 2" >> /etc/fstab
grep -q "^$IMG .*X-fstrim.notrim" /etc/fstab || sed -i "s#^$IMG $MEDIA_ROOT ext4 loop,nodev,nosuid,noexec #$IMG $MEDIA_ROOT ext4 loop,nodev,nosuid,noexec,X-fstrim.notrim #" /etc/fstab
mountpoint -q "$MEDIA_ROOT" || mount "$MEDIA_ROOT"

echo "== 1. service accounts"
getent group i2hub-media >/dev/null || groupadd --system --gid "$MEDIA_UID" i2hub-media
getent passwd i2hub-media >/dev/null || useradd --system --uid "$MEDIA_UID" --gid "$MEDIA_UID" \
  --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin i2hub-media
getent group i2hub-web >/dev/null || groupadd --system --gid "$WEB_GID" i2hub-web

echo "== 2. existing files -> i2hub-media, no world access"
rm -rf "$MEDIA_ROOT/lost+found"
chown -R "$MEDIA_UID:$MEDIA_UID" "$MEDIA_ROOT"
chmod -R o-rwx "$MEDIA_ROOT"

echo "== 3. layout: $MEDIA_ROOT/i2hub/{images,documents,system}"
APP="$MEDIA_ROOT/i2hub"
image_folders=(profile-photos profile-covers org-logos org-covers institution-logos institution-covers post-images)
install -d -o "$MEDIA_UID" -g "$WEB_GID" -m 0710 "$APP" "$APP/images"
install -d -o "$MEDIA_UID" -g "$MEDIA_UID" -m 0700 "$APP/documents" "$APP/system" \
  "$APP/documents/post-documents" "$APP/documents/resumes" "$APP/documents/org-logo-files" \
  "$APP/system/ingest" "$APP/system/evidence" "$APP/system/tmp"
find "$APP/documents" "$APP/system" -type d -exec chmod 0700 {} +
find "$APP/documents" "$APP/system" -type f -exec chmod 0600 {} +
for folder in "${image_folders[@]}"; do
  install -d -o "$MEDIA_UID" -g "$WEB_GID" -m 0710 "$APP/images/$folder"
  install -d -o "$MEDIA_UID" -g "$MEDIA_UID" -m 0700 "$APP/images/$folder/original"
  install -d -o "$MEDIA_UID" -g "$WEB_GID" -m 2750 "$APP/images/$folder/display"
  chown -R "$MEDIA_UID:$WEB_GID" "$APP/images/$folder/display"
  find "$APP/images/$folder/display" -type d -exec chmod 2750 {} +
  find "$APP/images/$folder/display" -type f -exec chmod 0640 {} +
done
install -d -o "$MEDIA_UID" -g "$WEB_GID" -m 2750 "$APP/images/link-previews"
# The root only lets the two accounts pass through; nobody can list it.
chown root:root "$MEDIA_ROOT"
chmod 0711 "$MEDIA_ROOT"

echo "== 4. mount options"
findmnt -no SOURCE,OPTIONS "$MEDIA_ROOT"
findmnt -no OPTIONS "$MEDIA_ROOT" | grep -q noexec || { echo "noexec missing on $MEDIA_ROOT" >&2; exit 1; }
df -h "$MEDIA_ROOT"
echo "== done. Grow later with: sudo bash $0 grow <size>"
