#!/usr/bin/env bash
# Opens the asset folder with programs that other people wrote: the WebDAV test suite litmus, rclone, and a mounted disk (davfs2).
# Run: npm run build && bash scripts/dav-check.sh   (needs litmus and rclone; the disk needs davfs2 and the right to mount)
set -euo pipefail
work=$(mktemp -d); port=${PORT:-5190}; url=http://127.0.0.1:$port/dav; cd "$(dirname "$0")/.."
STUDIO_FILES="$work/files" STUDIO_DAV_PASSWORD=check PORT=$port node server/main.ts > "$work/server.log" 2>&1 & server=$!
trap 'kill $server 2>/dev/null || true' EXIT
for _ in $(seq 30); do curl -fs "http://127.0.0.1:$port/studio/info" > /dev/null && break; sleep 1; done

(cd "$work" && litmus "$url/Assets/" studio check) > "$work/litmus.log" 2>&1 || { tr '\r' '\n' < "$work/litmus.log" | grep -E 'FAIL|summary'; exit 1; }
tr '\r' '\n' < "$work/litmus.log" | grep summary

export RCLONE_CONFIG_S_TYPE=webdav RCLONE_CONFIG_S_URL=$url RCLONE_CONFIG_S_VENDOR=other RCLONE_CONFIG_S_USER=studio; RCLONE_CONFIG_S_PASS=$(rclone obscure check); export RCLONE_CONFIG_S_PASS
rclone copy docs "S:Assets/Notes & ideas" -q && rclone check docs "S:Assets/Notes & ideas" --download -q && rclone moveto "S:Assets/Notes & ideas" S:Deliverables/docs -q && test -s "$work/files/Deliverables/docs/DESIGN.md" && echo "rclone copies, compares and moves a folder."

if command -v mount.davfs > /dev/null; then
  mkdir "$work/disk"; root=$([ "$(id -u)" = 0 ] || echo sudo)
  printf 'studio\ncheck\n' | $root mount -t davfs -o "uid=$(id -u)" "$url/" "$work/disk" > /dev/null
  cmp docs/DESIGN.md "$work/disk/Deliverables/docs/DESIGN.md"; echo "from a disk" > "$work/disk/Assets/disk.txt"; echo "Names in the list: $(ls "$work/disk/Deliverables/docs" 2> /dev/null | wc -l)"; $root umount "$work/disk" > /dev/null
  [ "$(cat "$work/files/Assets/disk.txt")" = "from a disk" ] && echo "It mounts as a disk, and files read and write."
fi
