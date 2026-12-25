#!/usr/bin/env bash
# Builds the Debian image into debian/: fs.json, files/ and sources.txt.
# Run as root on Linux x86-64. Needs: mmdebstrap debian-archive-keyring zstd python3 curl
# and build-ant.sh run before (or Go).
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/versions.env"
WORK=${WORK:-$HERE/../build/image}
OUT=$HERE/../debian
mkdir -p "$WORK"
WORK=$(cd "$WORK" && pwd)

fetch_tool() { # file sha256
    curl -fsSL --retry 5 -o "$WORK/$1" "https://raw.githubusercontent.com/copy/v86/$V86_TOOLS_REF/tools/$1"
    echo "$2  $WORK/$1" | sha256sum -c - >/dev/null
}
fetch_tool fs2json.py "$FS2JSON_SHA256"
fetch_tool copy-to-sha256.py "$COPY_TO_SHA256_SHA256"

mirror=https://snapshot.debian.org/archive
packages=$(cd "$HERE/packages" && cat ./*.list | paste -sd,)
SOURCE_DATE_EPOCH=$(date -ud "${DEBIAN_SNAPSHOT:0:8}" +%s)
export SOURCE_DATE_EPOCH

[ -x "$HERE/../build/ant/ant" ] || "$HERE/build-ant.sh"

mmdebstrap --mode=root --architectures=i386 --variant=standard \
    --keyring=/usr/share/keyrings/debian-archive-keyring.gpg \
    --aptopt='Acquire::Check-Valid-Until "false"' \
    --aptopt='Acquire::Retries "5"' \
    --include="$packages" \
    --customize-hook="$HERE/customize.sh \"\$1\"" \
    "$DEBIAN_SUITE" "$WORK/rootfs.tar" \
    "deb $mirror/debian/$DEBIAN_SNAPSHOT $DEBIAN_SUITE main" \
    "deb $mirror/debian/$DEBIAN_SNAPSHOT $DEBIAN_SUITE-updates main" \
    "deb $mirror/debian-security/$DEBIAN_SNAPSHOT $DEBIAN_SUITE-security main"

python3 "$HERE/normalize-tar.py" "$WORK/rootfs.tar" "$WORK/fs.tar"

rm -rf "$OUT" "$WORK/files"
mkdir -p "$OUT/files" "$WORK/files"
python3 "$WORK/fs2json.py" --zstd --out "$OUT/fs.json" "$WORK/fs.tar"
python3 "$WORK/copy-to-sha256.py" "$WORK/fs.tar" "$WORK/files" >"$WORK/copy.log" 2>&1
# Same result as "copy-to-sha256.py --zstd", but on all cores.
find "$WORK/files" -type f -print0 | xargs -r -0 -P "$(nproc)" -n 100 zstd -q -19 --rm
find "$WORK/files" -type f -exec mv -t "$OUT/files" {} +
tar -xOf "$WORK/fs.tar" usr/share/os-browser-sources.txt >"$OUT/sources.txt"

echo "rootfs: $(du -h "$WORK/rootfs.tar" | cut -f1)  site image: $(du -sh "$OUT" | cut -f1)  files: $(find "$OUT/files" -type f | wc -l)"
