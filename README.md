# os-browser

A Debian system that runs entirely in a browser tab: <https://deso82.github.io/os-browser/>

**Status: M1.** The page cold-boots Debian 12 (i386, standard system) to a shell. Starting takes a minute or two,
and files are lost on reload; both are next on the [plan](PLAN.md).

## Develop

The app has no build step. The Debian image (`debian/`) is built, not committed:

```sh
sudo apt-get install mmdebstrap debian-archive-keyring zstd
sudo image/build.sh # x86-64 Linux, about 5 minutes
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
| Add packages | Edit `image/packages/*.list` |

A push to `main` builds the image, tests it in five browser profiles and deploys to GitHub Pages
(Settings → Pages → Source must be **GitHub Actions**).

## Licence

MIT for the project code. Bundled components: [THIRD_PARTY.md](THIRD_PARTY.md).
