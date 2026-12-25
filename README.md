# os-browser

A Debian system that runs entirely in a browser tab: <https://deso82.github.io/os-browser/>

**Version 1.0.** The [device checks](docs/devices.md) on real hardware are still open. The page restores a snapshot of a booted Debian 12 (i386, standard system), so it is ready within
seconds. Add `?boot` to the address to watch a real boot instead.

- **Three editions,** chosen on the first visit; **Files → Change edition** asks again:
  - **Standard:** Debian with basic tools, and Geany as a light IDE.
  - **Developer:** adds Rust, Node.js, npm, PHP, Ruby, Lua, SQLite, pip, debuggers, build tools and Git tools. Geany
    is a light IDE with a file tree, projects and Git markers; `micro` is an editor for the terminal.
  - **Kids:** Tux Paint, TuxMath, Tux Typing, chess, memory, puzzles and Python's turtle, without sound. It has its own
    home folder and no chat or network. It is not a lock: anyone can change the edition.
- **Change edition:** with the selector in the top bar on wide screens, or with **Files → Change edition**.
- **Claude:** the Standard and Developer editions have Anthropic's `ant` tool and a small `claude` command. Connect a
  network under **Net**, sign in once with `ant auth login --no-browser` (a Claude Console account, not claude.ai), then
  `claude "question"` or `dmesg | claude what is wrong`. Questions are billed to that account, so set a spending limit.
  The sign-in is kept in your home folder, **also in exported backups**; `ant auth logout` removes it.
- **Trackpad:** on a touch screen, press **Trackpad** at the bottom of the desktop. A finger then moves the large white pointer;
  tap to click, hold for a right click, tap and then tap-and-move to drag.
- **More room:** the top and bottom bars are hidden; the small arrow at each edge shows and hides them.
- **Faster programs:** after the start, the files of common programs are fetched in the background (up to 50 MB; not when
  the browser asks to save data), so they open without waiting for the network.
- **Choose tools:** in the Developer and Kids editions, **Files → Choose tools** removes what you do not need from the menu
  and the command line. Tick it again to get it back.
- **Terminal or desktop:** you choose on the first visit, and the button at the top switches (this restarts the machine).
  The desktop is IceWM with a file manager, a text editor and a terminal. The first start of a program takes some seconds.
- **Touch:** tap is a click, long press a right click, two fingers scroll. The bar below has a keyboard button.
- **Copy and paste** between your device and Debian: the **Copy** and **Paste** buttons, or the usual shortcuts.
  In a terminal, Ctrl+C copies only selected text and otherwise stops the program.

- **Chat:** pick a name, then share a room code or invite link. People in the same room exchange messages and files
  (up to 50 MB) while both are online. Public [Nostr](https://nostr.com) relays introduce the browsers; the content then
  goes directly between them (WebRTC). Relays and the people in the room can see your IP address, names are not checked,
  and nothing is kept after you leave. Some strict networks block direct connections.
- **Your home folder is kept** in this browser, on this device. Everything else, such as installed packages, is lost on reload.
- **Files** (top right) uploads, downloads, and exports or imports a backup. Browsers may delete stored data, so keep a backup.
- **Network:** off by default. Enter a Wisp relay under **Net** to use `apt`, `curl` or `git`
  ([how to run one](docs/networking.md)).
- **Offline:** the page starts without a network after one visit. Basic commands work offline, and so do
  programs you have used before. Others wait until the network is back.
- **Install it:** "Add to Home Screen" or "Install" in the browser menu. On an iPhone, the installed app does not share files
  with Safari: export a backup in Safari first, then import it in the app.

## Security and privacy

- Debian runs inside the browser's sandbox and sees only the files you give it.
- There is no server of this project and no tracking. Your files stay in this browser. Chat and the network, when you
  use them, go through relays run by others or by you, as described above.
- All sites under one `github.io` account share storage, so another site of the same account could read it.
- To remove everything stored: **Files → Erase everything**.

The [plan](PLAN.md) has the design.

## Develop

The app has no build step. The Debian image (`debian/`) is built, not committed:

```sh
sudo apt-get install mmdebstrap debian-archive-keyring zstd
sudo image/build.sh          # x86-64 Linux, about 5 minutes
sudo chown -R "$USER" debian
node image/make-state.mjs    # boots it once and saves the snapshot, about 2 minutes
# The other editions, after the standard one: the same two scripts with "dev" or "kids"
```

```sh
npm ci
npm run serve       # http://localhost:8080/os-browser/
npm run typecheck
npm test            # unit tests and a headless Debian boot
npm run test:e2e    # needs: npx playwright install
```

| Task | How |
|------|-----|
| Update v86 or xterm.js | Change `package.json`, then `npm run vendor` |
| Debian security updates | Raise `DEBIAN_SNAPSHOT` in `image/versions.env` |
| Add packages | Edit `image/packages/*.list`. The site must stay below 900 MB. |

Rebuild the snapshot after changing v86, `src/config.js` or the image.

A push to `main` builds the image, tests it as an Android phone and an iPhone, and deploys to GitHub Pages
(Settings → Pages → Source must be **GitHub Actions**).

## Licence

MIT for the project code. Bundled components: [THIRD_PARTY.md](THIRD_PARTY.md).
