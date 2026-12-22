# Third-party software

The MIT licence in `LICENSE` covers this project's own code only.

| Component | Files | Licence | Source |
|-----------|-------|---------|--------|
| v86 0.5.494 | `vendor/v86/` | BSD-2-Clause | https://github.com/copy/v86 |
| xterm.js 6.0.0, addon-fit 0.11.0 | `vendor/xterm/` | MIT | https://github.com/xtermjs/xterm.js |
| SeaBIOS (as shipped by v86) | `vendor/bios/` | LGPL-3.0 | https://www.seabios.org, `bios/` in the v86 repository |
| Linux 6.12.123 | `guest/bzimage` | GPL-2.0 | URL and SHA-256 in `image/m0/versions.env` |
| BusyBox 1.36.1 | `guest/bzimage` | GPL-2.0 | URL and SHA-256 in `image/m0/versions.env` |
| glibc (statically linked into BusyBox) | `guest/bzimage` | LGPL-2.1 | Ubuntu 24.04 `glibc` source package |

`image/m0/build.sh`, with `kernel.config`, rebuilds `guest/bzimage`.
