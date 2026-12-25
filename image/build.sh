#!/usr/bin/env bash
# Usage: build.sh [standard|dev|kids]
# Builds the Debian image into debian/: fs.json, files/ and sources.txt, or for another edition
# fs-dev.json and so on. The editions share files/, so what they have in common is stored once.
# "standard" empties debian/ first; build the others after it.
# Run as root on Linux x86-64. Needs: mmdebstrap debian-archive-keyring zstd python3 curl
# and, except for kids, build-ant.sh run before (or Go).
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/versions.env"
EDITION=${1:-standard}
case $EDITION in
    standard) lists=(common console desktop standard) suffix= ;;
    dev | kids) lists=(common console desktop "$EDITION") suffix=-$EDITION ;;
    *) echo "Unknown edition: $EDITION" >&2; exit 2 ;;
esac
WORK=${WORK:-$HERE/../build/image$suffix}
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
packages=$(cd "$HERE/packages" && cat "${lists[@]/%/.list}" | paste -sd,)
options=()
# The picture stamps alone are 160 MB.
[ "$EDITION" != kids ] || options+=(--dpkgopt='path-exclude=/usr/share/tuxpaint/stamps/*')
SOURCE_DATE_EPOCH=$(date -ud "${DEBIAN_SNAPSHOT:0:8}" +%s)
export SOURCE_DATE_EPOCH

[ "$EDITION" = kids ] || [ -x "$HERE/../build/ant/ant" ] || "$HERE/build-ant.sh"

mmdebstrap --mode=root --architectures=i386 --variant=standard \
    --keyring=/usr/share/keyrings/debian-archive-keyring.gpg \
    --aptopt='Acquire::Check-Valid-Until "false"' \
    --aptopt='Acquire::Retries "5"' \
    --include="$packages" "${options[@]}" \
    --customize-hook="$HERE/customize.sh \"\$1\" $EDITION" \
    "$DEBIAN_SUITE" "$WORK/rootfs.tar" \
    "deb $mirror/debian/$DEBIAN_SNAPSHOT $DEBIAN_SUITE main" \
    "deb $mirror/debian/$DEBIAN_SNAPSHOT $DEBIAN_SUITE-updates main" \
    "deb $mirror/debian-security/$DEBIAN_SNAPSHOT $DEBIAN_SUITE-security main"

python3 "$HERE/normalize-tar.py" "$WORK/rootfs.tar" "$WORK/fs.tar"

[ "$EDITION" != standard ] || rm -rf "$OUT"
rm -rf "$WORK/files"
mkdir -p "$OUT/files" "$WORK/files"
python3 "$WORK/fs2json.py" --zstd --out "$OUT/fs$suffix.json" "$WORK/fs.tar"
python3 "$WORK/copy-to-sha256.py" "$WORK/fs.tar" "$WORK/files" >"$WORK/copy.log" 2>&1
# Same result as "copy-to-sha256.py --zstd", but on all cores.
(cd "$WORK/files" && find . -type f -printf '%f\n') | while read -r name; do
    # Another edition may have it already.
    [ ! -e "$OUT/files/$name.zst" ] || rm "$WORK/files/$name"
done
find "$WORK/files" -type f -print0 | xargs -r -0 -P "$(nproc)" -n 100 zstd -q -19 --rm
find "$WORK/files" -type f -exec mv -t "$OUT/files" {} +
tar -xOf "$WORK/fs.tar" usr/share/os-browser-sources.txt >"$OUT/sources$suffix.txt"

echo "$EDITION: rootfs: $(du -h "$WORK/rootfs.tar" | cut -f1)  site image: $(du -sh "$OUT" | cut -f1)  files: $(find "$OUT/files" -type f | wc -l)"
