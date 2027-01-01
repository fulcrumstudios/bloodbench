#!/bin/sh
set -eu
export HOME=/home/bloodrepro
mkdir -p /app/.repro-store/verdicts
chown -R 10001:10001 /app/.repro-store
exec setpriv --reuid=10001 --regid=10001 --clear-groups -- "$@"
