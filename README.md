# os-browser

A Debian system that runs entirely in a browser tab: <https://deso82.github.io/os-browser/>

**Status: M0.** The page boots a small Linux + BusyBox test guest to a shell. Debian arrives in M1.
See [PLAN.md](PLAN.md).

## Develop

GitHub Pages serves the `main` branch root as is, so there is no build step.

```sh
npm ci
npm run serve       # http://localhost:8080/os-browser/
npm run typecheck
npm test            # unit tests and a headless boot of the guest
npm run test:e2e    # needs: npx playwright install
```

| Task | Command |
|------|---------|
| Update v86 or xterm.js | change `package.json`, then `npm run vendor` |
| Rebuild the guest | `image/m0/build.sh` (Linux; see the script for packages) |

## Licence

MIT for the project code. Bundled components: [THIRD_PARTY.md](THIRD_PARTY.md).
