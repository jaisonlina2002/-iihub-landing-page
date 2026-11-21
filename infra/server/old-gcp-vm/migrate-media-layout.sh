#!/usr/bin/env bash
# One-time move of existing media into the organised layout under
# /srv/media/i2hub (images/, documents/, system/). Safe to re-run: it only moves
# what is still in the old places. It never deletes a file; anything it cannot
# identify goes to system/tmp/review/ for a person to look at.
#
# Run as root on the staging VM, right after deploying the build that uses
# /srv/media/i2hub (and after setup-media-disk.sh has created the new folders):
#   sudo bash migrate-media-layout.sh
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Run as root (sudo)." >&2; exit 1; }

DISK=/srv/media
APP="$DISK/i2hub"
UIDGID=10001:10001
WEB=10001:10002
[[ -d "$APP/images" && -d "$APP/documents" ]] || { echo "Run setup-media-disk.sh first ($APP is missing)." >&2; exit 1; }

moved=0; review=0
shard_dest() { local base="$1" key="$2"; echo "$base/${key:0:2}/${key:2:2}/$key"; }
move_file() { # src dest owner
  local src="$1" dest="$2" owner="$3"
  [[ -e "$dest" ]] && { echo "   exists, kept both: $dest"; dest="$dest.dup-$(date +%s)"; }
  install -d -o "${owner%%:*}" -g "${owner##*:}" -m 0700 "$(dirname "$dest")"
  mv "$src" "$dest"; chown "$owner" "$dest"; moved=$((moved + 1))
}

echo "== 1. images: /srv/media/<kind> -> i2hub/images/<kind>"
for kind in profile-photos profile-covers org-logos org-covers institution-logos institution-covers post-images; do
  old="$DISK/$kind"; [[ -d "$old" ]] || continue
  for part in original display; do
    [[ -d "$old/$part" ]] || continue
    while IFS= read -r -d '' f; do
      rel="${f#"$old/$part/"}"
      dest="$APP/images/$kind/$part/$rel"
      install -d -o 10001 -g "$([[ $part == display ]] && echo 10002 || echo 10001)" -m "$([[ $part == display ]] && echo 2750 || echo 0700)" "$(dirname "$dest")"
      [[ -e "$dest" ]] || { mv "$f" "$dest"; moved=$((moved + 1)); }
    done < <(find "$old/$part" -type f -print0)
  done
  chown -R "$WEB" "$APP/images/$kind/display"; find "$APP/images/$kind/display" -type f -exec chmod 0640 {} +
  find "$old" -depth -type d -empty -delete 2>/dev/null || true
  echo "   $kind: done"
done

echo "== 2. post documents and logo files (old flat folders)"
psql() { docker exec i2hub-postgres psql -U "${POSTGRES_USER:-iihub}" -d "${POSTGRES_DB:-iihub}" -Atc "$1"; }
attachments=" $(psql 'select storage_ref from post_attachments' | tr '\n' ' ') "
logos=" $(psql 'select storage_ref from org_logos' | tr '\n' ' ') "
echo "   database: $(wc -w <<<"$attachments") post documents, $(wc -w <<<"$logos") logo files"

for root in "$DISK" "$DISK/post-attachments"; do
  for area in clean quarantine infected incoming; do
    dir="$root/$area"; [[ -d "$dir" ]] || continue
    while IFS= read -r -d '' f; do
      key="$(basename "$f")"
      if [[ "$area" == clean && "$attachments" == *" $key "* ]]; then
        move_file "$f" "$(shard_dest "$APP/documents/post-documents" "$key")" "$UIDGID"
      elif [[ "$area" == clean && "$logos" == *" $key "* ]]; then
        move_file "$f" "$(shard_dest "$APP/documents/org-logo-files" "$key")" "$UIDGID"
      else
        # Unscanned, infected, or not referenced by any row: keep for review.
        move_file "$f" "$APP/system/tmp/review/${root##*/}-$area/$key" "$UIDGID"
        review=$((review + 1))
      fi
    done < <(find "$dir" -type f -print0)
    find "$dir" -depth -type d -empty -delete 2>/dev/null || true
  done
  [[ "$root" != "$DISK" ]] && find "$root" -depth -type d -empty -delete 2>/dev/null || true
done

echo "== 3. empty old folders removed"
for d in ingest public private evidence tmp link-previews post-documents resumes; do
  [[ -d "$DISK/$d" ]] && find "$DISK/$d" -depth -type d -empty -delete 2>/dev/null || true
done

echo "== done: $moved files moved, $review kept in i2hub/system/tmp/review for a person to check"
echo "   /srv/media now holds:"; ls -la "$DISK"
