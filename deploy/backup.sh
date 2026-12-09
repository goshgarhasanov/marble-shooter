#!/usr/bin/env bash
# Nightly encrypted database backup. Encrypted with the PUBLIC age key only:
# the server cannot read its own backups, so a stolen server leaks no history.
# Restore (on a trusted machine):
#   age -d -i marble-backup.key marble-YYYYMMDD.sql.gz.age | gunzip | psql ...
set -euo pipefail
umask 077
DIR=/var/backups/marble
KEEP_DAYS=14
STAMP="$(date -u +%Y%m%d-%H%M)"
OUT="$DIR/marble-$STAMP.sql.gz.age"

sudo -u postgres pg_dump --format=plain --no-owner --no-privileges marble \
  | gzip -9 \
  | age -R /etc/marble/backup.pub > "$OUT.tmp"
mv "$OUT.tmp" "$OUT"

# Sanity: a backup smaller than 1 KB means something went wrong.
[ "$(stat -c %s "$OUT")" -gt 1024 ] || { echo "backup suspiciously small: $OUT" >&2; exit 1; }

find "$DIR" -name 'marble-*.sql.gz.age' -mtime +"$KEEP_DAYS" -delete
echo "backup ok: $OUT"
# Copy off-site too (rsync/rclone to another host or bucket). A backup on the
# same disk does not survive the disk.
