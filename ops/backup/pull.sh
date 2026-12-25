#!/bin/sh
# Copy the server's database dumps to this computer, so losing the server does
# not lose the backups. Run it daily from cron or a systemd timer:
#
#   ops/backup/pull.sh <ssh-host> [target-dir] [remote-backups-dir]
#
# A dump deleted on the server stays in the copy until it is PULL_KEEP_DAYS old.
# Fails when the newest dump is over two days old, so a backup service that
# stopped does not go unnoticed.
set -eu
umask 077

HOST="${1:?usage: pull.sh <ssh-host> [target-dir] [remote-backups-dir]}"
DIR="${2:-$HOME/codeclass-backups}"
REMOTE="${3:-repos/CodeClass/backups}"
KEEP_DAYS="${PULL_KEEP_DAYS:-90}"

mkdir -p "$DIR"
rsync -t --chmod=F600 --ignore-existing --timeout=60 -e 'ssh -o BatchMode=yes -o ConnectTimeout=20' \
  "$HOST:$REMOTE/codeclass-*.dump" "$DIR/"

if [ -z "$(find "$DIR" -name 'codeclass-*.dump' -size +0 -mtime -2)" ]; then
  echo "The newest dump in $DIR is over two days old: check the backup service on $HOST" >&2
  exit 1
fi
find "$DIR" -name 'codeclass-*.dump' -mtime +"$KEEP_DAYS" -print -delete | sed 's/^/pruned: /'
echo "$(find "$DIR" -name 'codeclass-*.dump' | wc -l) dumps in $DIR"
