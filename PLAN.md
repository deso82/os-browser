# OS Browser: Project Plan

A real Debian system running entirely inside a browser tab, on desktop, tablet or phone. It is served as static files from GitHub Pages, with no backend.

Status: **M0 to M7 implemented** (see section 13); released as 1.0; the [device checks](docs/devices.md) are still open. Items marked *(est.)* are estimates to be measured in the milestone named beside them.

---

## 1. Goals

| # | Goal | Acceptance test |
|---|------|-----------------|
| G1 | Genuine Debian | `/etc/os-release` says Debian 12; `apt` and `dpkg` work |
| G2 | Any device | Boots in current Chrome, Edge, Firefox and Safari, including iOS and Android |
| G3 | GitHub only | Source, build, releases and hosting all on GitHub |
| G4 | Fast start | Console usable in under 15 s on a 50 Mbit/s desktop connection *(target, M2)* |
| G5 | Work survives reload | Files in `/home/user` persist on the device |
| G6 | Works offline | Previously used programs start without a network |

**Non-goals for v1:** 64-bit guests, GPU/3D, multi-core, running heavy apps (Firefox, LibreOffice) at usable speed, user accounts, cloud sync.

## 2. Key decisions

| Topic | Decision | Reason |
|-------|----------|--------|
| Emulator | [v86](https://github.com/copy/v86), pinned npm version | BSD-2-Clause, JITs x86 to WebAssembly, pure client side. No `SharedArrayBuffer`, so it needs no COOP/COEP headers, which Pages cannot set |
| Debian release | **12 "bookworm", i386** | v86 has no 64-bit support. Debian 13 has only a partial i386 userland, with no kernel or installer. Bookworm LTS covers i386 until 30 June 2028 |
| Package set | Debian **standard** (`Priority: standard`) | Same base as the installer's "standard system utilities" |
| Rootfs | 9p, content-addressed files, zstd | Only files actually opened are downloaded; unchanged files stay cached between releases |
| Startup | Restore a prebuilt memory snapshot | Avoids a slow emulated cold boot |
| UI | TypeScript + Vite, no framework | Small bundle, few dependencies |
| Terminal | xterm.js over serial | Real text, copy/paste, mobile keyboards |
| Hosting | GitHub Pages through Actions | Meets G3 |

**Rejected alternatives**

- **CheerpX/WebVM:** faster, but proprietary; its terms restrict self-hosting the engine.
- **container2wasm / QEMU-wasm:** can run 64-bit, but slower to start and heavier. Reconsider in 2028.
- **Server VM with noVNC:** needs a paid backend, which breaks G3.
- **JavaScript imitation desktop:** not a real Debian.

## 3. Constraints

| Constraint | Effect on design |
|------------|------------------|
| Pages site max **1 GB** | CI fails above 900 MB |
| Pages soft bandwidth **100 GB/month** | At 33 MB per first Console start (measured, M2), about 3,000 new visitors/month. Lazy loading and caching matter |
| Pages deployment timeout **10 min** | Watch the number of files as well as the size |
| Pages on a **private repo needs a paid plan** | The repo will be public, so the free plan is enough. Make it public before M0 |
| Git blocks files over 100 MB | Never commit images; ship them as Actions artifacts |
| Browsers have no raw sockets | Internet access needs a relay (section 8) |
| Mobile tabs have tight memory limits | Smaller console profile is the mobile default |
| Snapshot tied to RAM size and image | One snapshot per profile and image version |

## 4. Architecture

```
┌──────────────────────── Browser tab ─────────────────────────┐
│ UI shell: launcher · toolbar · settings · touch keys         │
│   ├─ xterm.js  ◄── serial ttyS0 ──┐                          │
│   ├─ canvas    ◄── VGA ───────────┤                          │
│   └─ file up/download ◄── 9p ─────┤                          │
│                          ┌────────┴────────┐                 │
│                          │ v86 (JS + WASM) │                 │
│                          │ Debian 12 i386  │                 │
│                          └────────┬────────┘                 │
│   OPFS: home, snapshots ◄─────────┼──► network backend ──────┼─► optional relay
│   Service worker: Cache API ◄─────┘                          │
└──────────────────────────────┬───────────────────────────────┘
                               │ HTTPS, static files
                    GitHub Pages (app + image)
                               ▲
              GitHub Actions: build → boot test → deploy
```

**Start sequence**

1. Load the shell, check WebAssembly and storage support, choose a profile.
2. Fetch `manifest.json`: image version, URLs, sizes, hashes.
3. Restore the user's snapshot if it matches the image version; otherwise the stock snapshot.
4. After a stock restore, import the saved home archive.
5. Set the guest clock, reseed randomness, renew DHCP.
6. Attach terminal or canvas. Fetch other files on demand.

If restoring fails, fall back to a cold boot and show progress.

## 5. Repository skeleton

```
os-browser/
├── PLAN.md
├── README.md
├── LICENSE                      # project code only
├── THIRD_PARTY.md               # v86, SeaBIOS, xterm.js, Debian
├── package.json
├── tsconfig.json
├── vite.config.ts               # base: '/os-browser/'
├── index.html
├── public/
│   ├── manifest.webmanifest     # installable PWA
│   ├── icons/
│   └── bios/                    # seabios.bin, vgabios.bin
├── src/
│   ├── main.ts                  # start sequence
│   ├── config.ts                # profiles, defaults
│   ├── vm/
│   │   ├── emulator.ts          # only file that touches the v86 API
│   │   ├── lifecycle.ts         # start, pause, reset, restore
│   │   ├── control.ts           # host/guest commands over ttyS1
│   │   └── manifest.ts          # fetch and validate manifest
│   ├── storage/
│   │   ├── opfs.ts
│   │   ├── home.ts              # /home export and import
│   │   └── snapshots.ts
│   ├── net/
│   │   └── backend.ts           # off | fetch | wisp | wsproxy
│   ├── ui/
│   │   ├── launcher.ts
│   │   ├── terminal.ts
│   │   ├── display.ts           # canvas, scaling, pointer
│   │   ├── touchbar.ts          # Esc Tab Ctrl Alt arrows
│   │   ├── files.ts             # drag/drop, download
│   │   ├── settings.ts
│   │   └── styles.css
│   └── sw.ts                    # service worker
├── image/
│   ├── build.sh                 # rootfs → 9p → snapshot
│   ├── versions.env             # Debian snapshot date, v86 version
│   ├── packages/
│   │   ├── common.list
│   │   ├── console.list
│   │   └── desktop.list
│   ├── overlay/                 # copied into the rootfs
│   │   ├── etc/initramfs-tools/{modules,scripts/boot-9p}
│   │   ├── etc/systemd/system/  # autologin, control agent
│   │   ├── etc/apt/sources.list
│   │   └── usr/local/sbin/osb-agent
│   ├── hooks/                   # users, locale, cleanup
│   ├── make-9p.sh               # wraps v86 fs2json / copy-to-sha256
│   └── make-state.mjs           # headless boot, save snapshot
├── tests/
│   ├── unit/
│   ├── image/                   # boot in Node, check over serial
│   └── e2e/                     # Playwright
├── docs/
│   ├── architecture.md
│   ├── building.md
│   └── networking.md
└── .github/
    ├── dependabot.yml
    └── workflows/
        ├── ci.yml
        ├── image.yml
        └── deploy.yml
```

## 6. Debian image

### Profiles

| | **Console** (default, mobile) | **Desktop** |
|---|---|---|
| RAM | 256 MB (about 30 MB used after boot) | 512 MB *(M4)* |
| Interface | xterm.js | Xfce on canvas, 1024×768 |
| Contents | Debian standard + tools | Console + Xfce |
| Rootfs, compressed | 293 MB, 24,727 files | 450 MB *(est.)* |
| First download | 33 MB with the snapshot, 31 MB without | 150 MB *(est.)* |

Both profiles share one pool of content-addressed files, so common files are stored once.

### Packages

- **Base:** `mmdebstrap --variant=standard` (required + important + standard).
- **common:** `linux-image-686 systemd-sysv initramfs-tools locales sudo ca-certificates curl isc-dhcp-client zstd`
- **console:** `vim-tiny nano htop tmux git python3 build-essential`
- **desktop:** `xserver-xorg-core xserver-xorg-video-fbdev xserver-xorg-input-evdev xinit xfce4 xfce4-terminal mousepad fonts-dejavu-core dbus-x11`, plus a light browser such as `netsurf-gtk`

If the size budget fails, drop `build-essential` first; users can install it with `apt`.

### System configuration

- User `user` (uid 1000), autologin, passwordless `sudo`. The VM is a single-user sandbox.
- Locale `en_US.UTF-8`, timezone UTC; the app passes the browser timezone at start.
- Kernel command line: `rw root=host9p init=/bin/systemd console=ttyS0`, plus the options in `src/config.js`
- initramfs gets the `9p 9pnet 9pnet_virtio virtio_pci` modules and a script that mounts the 9p root.
- `ttyS0` is the user terminal; `ttyS1` is reserved for `osb-agent`.
- Disabled: `apt-daily*` timers, `systemd-timesyncd`, man-db rebuilds.
- Removed: apt caches and lists, logs. **Kept:** `/usr/share/doc/*/copyright` (licence requirement).

### `osb-agent` commands (line-delimited JSON on ttyS1)

| Command | Action |
|---------|--------|
| `ping` | Readiness check |
| `set-time` | Set clock and timezone |
| `reseed` | Mix browser randomness into the kernel pool; regenerate machine-id |
| `net-up` | Renew DHCP |
| `resize` | Set terminal rows and columns |
| `export-home` / `import-home` | Archive to or from the 9p exchange folder |
| `sync` | Flush and drop caches before a snapshot |

### Build pipeline

1. `mmdebstrap --architectures=i386` against a dated `snapshot.debian.org` mirror produces `rootfs.tar`. A dated mirror makes builds repeatable.
2. Apply overlay and hooks; run `update-initramfs`.
3. `fs2json.py --zstd` and `copy-to-sha256.py --zstd` produce `fs.json` and `files/`.
4. Boot in Node with v86, wait for `osb-agent`, sync, save the snapshot, compress with zstd.
5. Write `manifest.json` and a list of source package versions.
6. Restore the snapshot in a fresh process and run the image tests.

v86's own [Debian recipe](https://github.com/copy/v86/tree/master/tools/docker/debian) (bookworm, Xfce, 9p, snapshot) already demonstrates this flow and is the reference.

### `manifest.json`

```json
{
  "schema": 1,
  "imageVersion": "2027.01.0",
  "debian": { "suite": "bookworm", "snapshot": "20270101T000000Z" },
  "v86": "0.5.494",
  "filesUrl": "image/files/",
  "profiles": {
    "console": {
      "memoryMB": 256,
      "fsUrl": "image/console/fs.json",
      "state": { "url": "image/console/state-<hash>.bin.zst", "size": 0, "sha256": "" }
    }
  }
}
```

## 7. Persistence

| Layer | Stored in | Saved when | Survives image update |
|-------|-----------|------------|-----------------------|
| Home archive (`home.tar.zst`) | OPFS | Every 60 s if changed, and when the tab is hidden | **Yes** |
| Full snapshot (RAM + changed files) | OPFS | "Save machine" button | No, tied to image version |
| Stock files | Cache API | On first read | Unchanged files only |

- Write to a temporary file, verify, then rename; keep one previous copy.
- Packages installed with `apt` survive only through a full snapshot. The UI must say so.
- Call `navigator.storage.persist()`. Safari can still evict data, so offer **Export/Import backup** and remind users.
- A Web Lock allows one writing tab; further tabs open read-only.
- Factory reset clears OPFS after confirmation.

## 8. Networking

| Mode | Needs | Provides |
|------|-------|----------|
| **Off** (default) | Nothing | Full local use |
| **Fetch** | Nothing, or a CORS proxy | HTTP to sites that allow cross-origin requests |
| **Wisp** | User-supplied `wisps://` relay | TCP: `apt`, `curl`, `git`, HTTPS |
| **wsproxy** | User-supplied `wss://` relay | Full Ethernet |

- GitHub Pages cannot host a relay. v1 lets users enter their own URL; `docs/networking.md` explains running one.
- A Pages site is HTTPS, so remote relays must use TLS.
- Never ship a shared public relay by default: it sees traffic metadata and invites abuse.
- M5 checks whether `apt` works in Fetch mode; do not promise it before then.

## 9. Any-device support

| Device | Default | Input |
|--------|---------|-------|
| Desktop | Console, Desktop offered | Keyboard, mouse, pointer lock |
| Tablet | Console, Desktop offered with a warning | Touch bar, trackpad-style pointer |
| Phone | Console | On-screen keyboard and touch bar |

- Installable PWA with a responsive layout and safe-area insets.
- Keep the terminal visible above the on-screen keyboard (`visualViewport`).
- Pause the VM when hidden (configurable) to save battery.
- On an out-of-memory crash, offer the Console profile on next launch.
- Accessibility: xterm.js screen-reader mode, full keyboard control, visible focus, reduced motion.

## 10. Security and licensing

**Security**

- The guest is confined to the browser sandbox and sees only files the user imports.
- CSP through a `<meta>` tag: `script-src 'self' 'wasm-unsafe-eval'; worker-src blob:` (v86 uses a blob worker); `connect-src` must allow user-supplied relays.
- The stock snapshot is public: include no secrets or SSH host keys, and always run `reseed` after restoring it.
- All `*.github.io/<repo>` sites of one account share an origin, and so share storage. Use a custom domain if other projects are hosted there.
- Pin Actions by commit SHA with minimal permissions. Rebuild the image monthly for Debian security updates.

**Licensing**

- Project code: MIT. v86: BSD-2-Clause. xterm.js: MIT. SeaBIOS: LGPL.
- Redistributing Debian binaries carries GPL source obligations. Publish exact source versions with each release, link to the matching `snapshot.debian.org` date, and confirm that this is sufficient before launch.
- Say "based on Debian" and "not affiliated with Debian"; follow the Debian trademark policy.

## 11. CI/CD

| Workflow | Trigger | Steps |
|----------|---------|-------|
| `ci.yml` | Pull request | Lint, type check, unit tests, app build, e2e with a tiny test image |
| `image.yml` | `image/**` change, monthly, manual | Build, boot test, size check, publish image as a Release asset |
| `deploy.yml` | Push to `main`, new image | Build app, fetch pinned image Release, assemble, check size, deploy to Pages, smoke test |

Images are served **from Pages**, not directly from Releases: Release downloads returned no CORS header when checked, so browser code cannot fetch them. Rollback means redeploying the previous image tag.

## 12. Testing

| Level | Tool | Covers |
|-------|------|--------|
| Unit | Vitest | Manifest, storage, agent protocol |
| Image | Node + v86 | Login, `apt --version`, no failed systemd units, snapshot restore |
| E2E | Playwright: Chromium, Firefox, WebKit | Start, type a command, reload, file still present, offline start |
| Manual | Real iPhone, Android phone, iPad | Memory, keyboard, touch, eviction |

**Budgets (CI fails above these):** app JS 300 KB gzipped excluding v86; Console first download 80 MB; site 900 MB.

## 13. Milestones

| # | Deliverable | Done when |
|---|-------------|-----------|
| **M0** | Scaffold, CI, Pages deployment of a small Linux image | Public URL boots to a shell on desktop and phone |
| **M1** | Debian Console image | Debian 12 cold-boots from 9p; real sizes and RAM recorded here |
| **M2** | Snapshot start and terminal UI | G1 and G4 pass |
| **M3** | Persistence, file transfer, PWA/offline | G5 and G6 pass |
| **M4** | Desktop mode, touch input, copy and paste | IceWM usable on desktop and tablet |
| **M5** | Networking | `apt update` works through a Wisp relay |
| **M6** | Hardening, docs, licence review, v1.0 | Device matrix passes; no open high-severity bugs |
| **M7** | Messages between users who are online | Two browsers exchange a message and a file |

**M0 as built** differs from sections 2, 5 and 11, because Pages serves the `main` branch root directly:

- Plain ES modules type-checked with `tsc` (no Vite, no build step); third-party files are committed in `vendor/`.
- No `deploy.yml`: merging to `main` publishes the site.
- Unit tests use `node:test`.

**M1 as built**

- `image/build.sh` builds Debian 12.15 with security updates up to the date in `image/versions.env`. It takes about 5 minutes.
- Measured on a cloud VM: cold boot 60 to 100 s, no failed systemd units. The sizes are in section 6. **Go**: size and memory are well inside the limits; M2's snapshot removes the slow boot.
- The image is too large for git, so the Pages source must be **GitHub Actions**. One workflow, `ci.yml`, builds the image (cached), tests it and deploys from `main`. It replaces the separate `image.yml` and `deploy.yml` of section 11, and images are not published as Releases.
- `osb-agent`, `manifest.json` and the profile switch are left to the milestones that need them (M2, M4).
- `networking.service` is masked until M5.

**M2 as built**

- `image/make-state.mjs` boots the image in Node, lets the guest zero its free memory, and saves the machine: 28 MB compressed. `debian/manifest.json` names the current snapshot by content hash.
- Measured in Chromium with throttled networking: prompt after **7.6 s at 50 Mbit/s** (G4: under 15 s), 15 s at 20 Mbit/s, 1.5 s without a limit. A cold boot takes 60 to 100 s and remains as the fallback.
- `osb-agent` (Python, JSON lines on ttyS1) knows `ping`, `setup` (size, clock, timezone, randomness, machine-id), `resize` and `shrink`. The other commands in section 6 follow with M3 and M5.
- The touch key bar (Esc, Tab, Ctrl, arrows) was moved here from M4, because phones cannot use a shell well without it.

**M3 as built** differs from section 7:

- The home archive is in IndexedDB, not OPFS: a transaction is stored completely or not at all, which replaces the write, verify and rename steps. One previous copy is kept and used if the current one cannot be read.
- The guest looks for changes every 5 s (less often if checking is slow) and when the tab is hidden. `~/.cache` is not saved.
- Files move through `/var/lib/os-browser` in the shared root file system. `osb-agent` gained `home_token`, `export_home`, `import_home`, `discard`, `list_folder`, `prepare_download`, `receive` and `warm_up`.
- `warm_up` runs on a first visit. It reads the shell's start files and basic tools, which the snapshot has in memory, so that they are there offline. A program that was never used waits until the network is back.
- `sw.js` keeps image files under their content hash (cache first) and everything else for offline use (network first). A new snapshot clears the old image files.
- Further tabs work but do not save.
- **Left out:** the full snapshot ("Save machine"). It would hold the memory and all changed files, and every image update would discard it. Until then, packages installed with `apt` are lost on reload; without networking (M5) there is little to install.

**M4 as built** differs from sections 6 and 9:

- IceWM instead of Xfce, because it is much lighter. Contents: Xorg (`modesetting` on `bochs-drm`), IceWM, pcmanfm, mousepad, xterm.
- One image and 256 MB for both modes, with one snapshot each (about 28 and 32 MB). The image is 525 MB.
- The page asks which mode to use on the first visit and remembers it; `?mode=terminal` or `?mode=desktop` also set it.
- v86's absolute mouse (`vmmouse`) puts the pointer exactly where the user clicks or taps. The screen takes the shape of the window.
- Copy and paste go through `osb-agent` (`set_clipboard`, `get_clipboard`, using `xclip`). Pasting sends Shift+Insert.
- Linux drops keystrokes that arrive in bursts, so text from on-screen keyboards is sent one key at a time. The first
  key press sets up X's keyboard and takes seconds, so the snapshot already includes one.
- A first program start takes 15 to 40 s, nearly all of it for code that v86 has not compiled yet; reading files matters little.
  So the desktop snapshot of each edition holds one hidden window of each taskbar program (`osb-prepare`), which
  `osb-open` shows at the first click: 3 to 7 s until it can be used. A second window starts the program as usual.
  This makes the snapshot about 15 MB larger.
- Tux Paint's hidden window is loaded completely and then stopped, as it uses the processor even when idle. It opens with
  a blank page, not the last drawing; the user's drawings are under "Open".
- Geany reads its settings only at the start and saves all of them when it closes. If the home folder has settings, osb-agent
  therefore replaces the hidden window in the background, unseen, once the home folder is loaded.
- Claude: Claude Code needs a 64-bit processor, and Anthropic does not let third-party apps offer the claude.ai sign-in.
  So the image holds `ant`, built from source for i386 (`image/build-ant.sh`), and `claude` to ask it one question.
- CodeLite was tried and left out: it starts in about 110 s, uses 98 MB of memory and opens a setup wizard first.

**M7 as built** (before M5 and M6)

- Rooms, not a public list: only people with the same code meet. The code is in the invite link's fragment, which is not sent to the server, and also encrypts what the relays see.
- [Trystero](https://github.com/dmotz/trystero) over public Nostr relays finds the peers; text and files go over WebRTC data channels. No accounts; names are free text.
- A received file is kept in memory until the user chooses **Download** or **Save in Debian**. Limit 50 MB.
- A fixed list of 13 relays (`RELAYS` in `src/chat/room.js`); the library's own choice was five little-known ones. The window shows how many answer, and says when someone cannot be reached directly.
- No TURN server: two browsers behind strict NATs cannot connect.
- Tests use a small relay (`scripts/relay.mjs`); the address can only be overridden with one on `localhost`.

**M5 as built**

- Wisp only, with an address the user enters under **Net**; no default. Fetch and wsproxy modes are left out.
- Turning it on or off restarts the machine. The page passes the relay to v86; the agent runs `dhclient`.
- The network card is virtio: the emulated NE2000 stalled once in CI (`transmit queue timed out`) and stayed offline.
- Names are resolved by the page over HTTPS at `cloudflare-dns.com`.
- Tests use a relay that connects only to the test server, so `apt update` through a real relay is not tested.

**M6 as built**

- Erasing also removes the settings in `localStorage`. The page refuses to run in a frame.
- Tests check the size budgets, and that the image holds no SSH host keys.
- The page links the licences and the Debian source versions. GPL-3.0 and the addon-fit licence were added.
- Not done: screen-reader mode, pausing a hidden machine,
  offering the terminal after running out of memory, and a monthly image rebuild (raise `DEBIAN_SNAPSHOT` by hand).
- Still open: [device checks](docs/devices.md) on real hardware.

**Editions as built** (Standard, Developer, Kids)

- Each is an image with its own index, snapshots and `sources` list. `files/` is named by content, so shared files are stored once.
- Pages allows 1 GB. Left out for size: Java, Go, Clang, GCompris, SuperTux and Tux Paint's stamps.
- Removing a tool deletes its programs after each start; the choice is in `localStorage`. It is for tidiness: unused tools are
  never downloaded anyway.
- `make-state.mjs` runs common programs and lists the files they read in `preload.json`. The page fetches these (up to 50 MB)
  after the start. On a slow connection this halves the first start of Node.js and Ruby; the rest is the emulated processor.
- Switching the edition replaces the files kept for offline use.
- 64-bit is not possible: v86 has no 64-bit extensions. This also rules out VS Code and VSCodium.

Order matters: M1 is the main go/no-go gate. If Debian standard is too large or slow, trim packages before building more UI.

## 14. Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Emulation too slow for Xfce | High | Console first; keep Desktop optional; trim services |
| iOS closes the tab for memory use | High | Small Console profile, frequent home saves |
| Pages bandwidth exceeded | Medium | Caching, lazy loading; put a CDN in front if needed |
| Many small files slow first use | Medium | Preload files read at start; bundle hot files |
| Snapshot breaks on v86 upgrade | Medium | Pin v86; rebuild image and snapshot together |
| Browser evicts user data | Medium | Persistent storage request, backup export |
| i386 Debian ends June 2028 | Certain | Review 64-bit emulators in 2027, or move to another i386 distribution |

## 15. Decisions

**Agreed**

- The repository will be public.
- Project code is MIT licensed.
- Debian's packages keep their own licences; their source is offered by linking Debian's `snapshot.debian.org`.
- Console first; the desktop (IceWM) follows at M4.
- The user chooses between terminal and desktop.

**Owner setup before M1 goes live**

- Settings → Pages → Source: **GitHub Actions**.

## References

- [v86](https://github.com/copy/v86): [networking](https://github.com/copy/v86/blob/master/docs/networking.md), [filesystem](https://github.com/copy/v86/blob/master/docs/filesystem.md)
- [Debian 13 release information](https://www.debian.org/releases/trixie/) (i386 status)
- [Bookworm LTS announcement](https://www.debian.org/News/2026/20260712)
- [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
- [WebVM / CheerpX terms](https://github.com/leaningtech/webvm)
