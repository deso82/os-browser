# Third-party software

The MIT licence in `LICENSE` covers this project's own code only.

| Component | Files | Licence | Source |
|-----------|-------|---------|--------|
| v86 0.5.494 | `vendor/v86/` | BSD-2-Clause | https://github.com/copy/v86 |
| xterm.js 6.0.0, addon-fit 0.11.0 | `vendor/xterm/` | MIT | https://github.com/xtermjs/xterm.js |
| Trystero 0.27.0, @noble/secp256k1 (bundled) | `vendor/trystero/` | MIT | https://github.com/dmotz/trystero |
| SeaBIOS (as shipped by v86) | `vendor/bios/` | LGPL-3.0 (`COPYING.LESSER`, with GPL-3.0 in `COPYING`) | https://www.seabios.org, `bios/` in the v86 repository |
| Anthropic CLI `ant` | `/usr/local/bin/ant` in the guest | Apache-2.0, see `/usr/share/doc/ant/copyright` in the guest; modified: `image/ant-patience.go` is added | https://github.com/anthropics/anthropic-cli, version in `image/versions.env` |
| Debian 12 packages | `debian/` on the published site | Various, see `/usr/share/doc/*/copyright` in the guest | Exact source versions in `debian/sources.txt` on the site; sources at `https://snapshot.debian.org/archive/debian/<date>/` and `.../debian-security/<date>/`, with the date from `image/versions.env` |

The licence texts are next to the files. `relay/` installs [wisp-python](https://pypi.org/project/wisp-python/) on your
host; it is not part of this repository or the site.

The Debian packages are distributed unchanged under their own licences; this project's MIT licence does not apply to
them.

`image/build.sh` rebuilds the Debian image. This project is based on Debian and is not affiliated with the Debian project.
