#!/bin/sh
# mmdebstrap customize hook. $1 is the root of the new system.
set -eu
root=$1
here=$(cd "$(dirname "$0")" && pwd)

cp -r --no-preserve=ownership,mode "$here/overlay/." "$root/"
# Claude in the terminal. build-ant.sh made "ant".
install -m 755 "$here/../build/ant/ant" "$root/usr/local/bin/ant"
install -D -m 644 "$here/../build/ant/LICENSE" "$root/usr/share/doc/ant/copyright"
chmod 440 "$root/etc/sudoers.d/os-browser"
chmod 755 "$root/usr/local/sbin/osb-agent" "$root/usr/local/bin/"* "$root/etc/X11/icewm/startup"
chroot "$root" systemctl enable osb-agent.service >/dev/null 2>&1

echo 'en_US.UTF-8 UTF-8' >>"$root/etc/locale.gen"
chroot "$root" locale-gen
echo 'LANG=en_US.UTF-8' >"$root/etc/default/locale"

# Where the page and osb-agent leave files for each other.
mkdir -m 700 "$root/var/lib/os-browser"

chroot "$root" useradd --create-home --uid 1000 --shell /bin/bash user
chroot "$root" passwd --delete user >/dev/null
# Nothing to show before the motd.
: >"$root/etc/issue"

# Background jobs that only cost time in an emulator.
for unit in apt-daily.timer apt-daily-upgrade.timer dpkg-db-backup.timer man-db.timer \
    fstrim.timer e2scrub_all.timer e2scrub_reap.service systemd-timesyncd.service \
    systemd-pstore.service; do
    chroot "$root" systemctl disable "$unit" >/dev/null 2>&1 || true
done

# Units without a purpose here: the agent brings up the network; no such devices or file systems.
chroot "$root" systemctl mask networking.service ifupdown-pre.service modprobe@.service \
    dev-hugepages.mount dev-mqueue.mount sys-kernel-debug.mount sys-kernel-tracing.mount \
    sys-kernel-config.mount sys-fs-fuse-connections.mount >/dev/null 2>&1

chroot "$root" update-initramfs -u

chroot "$root" dpkg-query -W -f '${source:Package} ${source:Version}\n' | sort -u >"$root/usr/share/os-browser-sources.txt"

# Without this, every program looks through all fonts at its first start. The cache is only valid for
# the times of the folders, which the image sets to SOURCE_DATE_EPOCH.
find "$root/usr/share/fonts" "$root/usr/local/share/fonts" -type d -exec touch -d "@$SOURCE_DATE_EPOCH" {} + 2>/dev/null || true
chroot "$root" fc-cache --system-only --force

# GitHub Pages limits the size of the site. The system is in English, so the translations are never read,
# and lto-dump only helps to debug the compiler.
find "$root/usr/share/locale" -mindepth 1 -maxdepth 1 -type d -exec rm -rf {} +
rm -f "$root"/usr/bin/*lto-dump*
chroot "$root" apt-get clean
rm -rf "$root"/var/lib/apt/lists/* "$root"/var/cache/debconf/*-old "$root"/var/log/*.log
: >"$root/etc/machine-id"
# Mark /etc and /var as up to date, so the first boot skips ldconfig and friends.
touch "$root/etc/.updated" "$root/var/.updated"
