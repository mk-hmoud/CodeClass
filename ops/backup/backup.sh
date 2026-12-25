#!/bin/sh
# Daily pg_dump of the CodeClass database into /backups, run by the compose
# "backup" service. It checks every hour and dumps when the newest file is a
# day old (or there is none), so restarts and redeploys never skip or double
# a day. Dumps older than BACKUP_KEEP_DAYS are deleted.
#
# Restore (custom format):
#   docker compose exec -T db pg_restore -U "$DB_USER" -d "$DB_NAME" --clean --if-exists < backups/codeclass-<stamp>.dump
set -eu
# The dumps hold password hashes and grades: owner only, including older ones.
umask 077
chmod 600 /backups/codeclass-*.dump 2>/dev/null || true

KEEP_DAYS="${BACKUP_KEEP_DAYS:-30}"
DIR=/backups

while true; do
  newest=$(find "$DIR" -name 'codeclass-*.dump' -mmin -1430 | head -n 1)
  if [ -z "$newest" ]; then
    stamp=$(date -u +%Y-%m-%dT%H%MZ)
    tmp="$DIR/.codeclass-$stamp.dump.partial"
    if pg_dump -h db -U "$PGUSER" -d "$PGDATABASE" -Fc -f "$tmp"; then
      mv "$tmp" "$DIR/codeclass-$stamp.dump"
      echo "$(date -u +%FT%TZ) backup written: codeclass-$stamp.dump ($(wc -c < "$DIR/codeclass-$stamp.dump") bytes)"
    else
      rm -f "$tmp"
      echo "$(date -u +%FT%TZ) BACKUP FAILED" >&2
    fi
  fi
  find "$DIR" -name 'codeclass-*.dump' -mtime +"$KEEP_DAYS" -print -delete | sed 's/^/pruned: /'
  sleep 3600
done
