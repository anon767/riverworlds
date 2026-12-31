#!/bin/sh
# Copy the working tree to the live directory and restart the service.
# The live server and client always change together.
set -e
SRC=$(cd "$(dirname "$0")/.." && pwd)
DST=${LIVE_DIR:-$HOME/riverworlds-live}
mkdir -p "$DST"
node --disable-warning=ExperimentalWarning "$SRC/tools/backup.mjs" "$SRC/data/world.db" || echo "backup failed (continuing)"
rsync -a --delete --exclude data --exclude .git --exclude test --exclude docs --exclude legacy-rpgmaker/.git "$SRC/" "$DST/"
sudo systemctl restart riverworlds
sleep 2
systemctl is-active riverworlds
