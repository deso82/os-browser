#!/usr/bin/env bash
# Builds guest/bzimage: a 32-bit kernel with a BusyBox initramfs inside.
# Needs: gcc-multilib make flex bison bc cpio xz-utils curl
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/versions.env"
WORK=${WORK:-$HERE/../../build/m0}
OUT=$HERE/../../guest
mkdir -p "$WORK" "$OUT"
WORK=$(cd "$WORK" && pwd)

export KBUILD_BUILD_TIMESTAMP='1970-01-01' KBUILD_BUILD_USER=os-browser KBUILD_BUILD_HOST=build

fetch() { # url sha256 file dir
    [ -f "$WORK/$3" ] || curl -fsSL -o "$WORK/$3" "$1"
    echo "$2  $WORK/$3" | sha256sum -c - >/dev/null
    rm -rf "$WORK/$4" && mkdir -p "$WORK/$4"
    tar xzf "$WORK/$3" -C "$WORK/$4" --strip-components=1
}
fetch "$LINUX_URL" "$LINUX_SHA256" linux.tgz linux
fetch "$BUSYBOX_URL" "$BUSYBOX_SHA256" busybox.tgz busybox

# BusyBox: static 32-bit. "tc" does not compile against current kernel headers.
cd "$WORK/busybox"
make defconfig >"$WORK/busybox.log" 2>&1
sed -i -e 's/.*CONFIG_STATIC[ =].*/CONFIG_STATIC=y/' \
       -e 's/^CONFIG_TC=y/# CONFIG_TC is not set/' \
       -e 's/.*CONFIG_EXTRA_CFLAGS[ =].*/CONFIG_EXTRA_CFLAGS="-m32 -march=i686"/' \
       -e 's/.*CONFIG_EXTRA_LDFLAGS[ =].*/CONFIG_EXTRA_LDFLAGS="-m32"/' .config
make -j"$(nproc)" busybox >>"$WORK/busybox.log" 2>&1 || { tail -30 "$WORK/busybox.log"; exit 1; }
strip busybox

# Kernel with the initramfs built in.
cd "$WORK/linux"
cat >"$WORK/initramfs.list" <<LIST
dir /bin 755 0 0
dir /dev 755 0 0
dir /etc 755 0 0
dir /proc 755 0 0
dir /sys 755 0 0
dir /tmp 1777 0 0
dir /root 700 0 0
nod /dev/console 600 0 0 c 5 1
file /bin/busybox $WORK/busybox/busybox 755 0 0
slink /bin/sh busybox 777 0 0
file /init $HERE/init 755 0 0
file /etc/motd $HERE/motd 644 0 0
file /etc/passwd $HERE/passwd 644 0 0
file /etc/group $HERE/group 644 0 0
LIST
make -s ARCH=x86 tinyconfig
cp "$HERE/kernel.config" "$WORK/fragment"
echo "CONFIG_INITRAMFS_SOURCE=\"$WORK/initramfs.list\"" >>"$WORK/fragment"
ARCH=x86 scripts/kconfig/merge_config.sh -m .config "$WORK/fragment" >/dev/null
make -s ARCH=x86 olddefconfig
make -j"$(nproc)" ARCH=x86 bzImage >"$WORK/linux.log" 2>&1 || { tail -30 "$WORK/linux.log"; exit 1; }

cp arch/x86/boot/bzImage "$OUT/bzimage"
ls -l "$OUT/bzimage"
