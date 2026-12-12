#!/usr/bin/env bash
# Nightly encrypted database backup. Encrypted with the PUBLIC age key only:
# the server cannot read its own backups, so a stolen server leaks no history.
# Runs from marble-backup.service (sandboxed, no capabilities, no user switch); it
# dumps as marble_owner, the role that owns every table.
# Restore: see docs/SECURITY.md, "Restore".
set -euo pipefail
umask 077
DIR=/var/backups/marble
KEEP_DAYS=14
STAMP="$(date -u +%Y%m%d-%H%M)"
OUT="$DIR/marble-$STAMP.sql.gz.age"

# DATABASE_URL of the owner role (root-only file).
set -a; . /etc/marble/owner.env; set +a

# --no-owner --no-privileges: the restore is run AS marble_owner into a
# database prepared by postgres.sql, so ownership and the app role's grants
# come from that role's default privileges, not from the dump.
pg_dump --format=plain --no-owner --no-privileges "$DATABASE_URL" \
  | gzip -9 \
  | age -R /etc/marble/backup.pub > "$OUT.tmp"
mv "$OUT.tmp" "$OUT"

# Sanity: a backup smaller than 1 KB means something went wrong.
[ "$(stat -c %s "$OUT")" -gt 1024 ] || { echo "backup suspiciously small: $OUT" >&2; exit 1; }

find "$DIR" -name 'marble-*.sql.gz.age' -mtime +"$KEEP_DAYS" -delete
echo "backup ok: $OUT"
# Off-site: a second machine PULLS these files (docs/SECURITY.md, "Backups").
# Pulling, with a read-only key, means a compromised server can neither
# reach nor delete the off-site copies.
