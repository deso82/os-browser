// Usage: make-state.mjs [standard|dev|kids]
// Boots the image once and saves the running machine twice: with the terminal, and
// with the desktop started. Writes debian/state-<build>-<mode>.bin.zst and
// debian/manifest.json, or manifest-dev.json and so on. Run after build.sh. Needs: zstd
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, rm, stat, writeFile } from "node:fs/promises";
import { editionFile, EDITIONS, GUEST, PROMPT } from "../src/config.js";
import { path, startNodeGuest } from "./guest.mjs";
import { findPreload } from "./preload.mjs";

const TIMEOUT_MS = 20 * 60_000;
/** Programs that are already open in the snapshot, but hidden; see osb-agent. */
const PREPARED = {
    standard: { programs: ["pcmanfm", "mousepad", "xterm"] },
    dev: { programs: ["pcmanfm", "mousepad", "xterm", "geany"] },
    kids: { programs: ["pcmanfm", "mousepad"], read: ["tuxpaint"] },
};
const start = Date.now();
const log = text => console.log(`${Math.round((Date.now() - start) / 1000)} s: ${text}`);

const edition = /** @type {import("../src/config.js").Edition} */ (process.argv[2] ?? "standard");
const modes = EDITIONS[edition];
if (!modes) throw new Error(`Unknown edition: ${edition}`);
const manifestPath = path(editionFile(GUEST.manifest, edition));

const guest = startNodeGuest(undefined, edition);
setTimeout(() => {
    console.error(`No snapshot after ${TIMEOUT_MS / 60_000} minutes. Console:\n${guest.output()}`);
    process.exit(1);
}, TIMEOUT_MS).unref();

await guest.waitFor(PROMPT);
log("booted");
const states = {};
async function save(mode, options = {}) {
    await guest.request("shrink", options, TIMEOUT_MS);
    await guest.emulator.stop();
    states[mode] = new Uint8Array(await guest.emulator.save_state());
    log(`${mode} saved`);
}
if (modes.includes("terminal")) {
    await save("terminal");
    await guest.emulator.run();
}
await guest.request("start_desktop", {}, TIMEOUT_MS);
log("desktop started");
// X sets up the keyboard at the first key press, which takes seconds and loses what is
// typed meanwhile. Press Shift once, so this has already happened.
guest.emulator.keyboard_send_scancodes([0x2a, 0xaa]);
await new Promise(resolve => setTimeout(resolve, 8_000));
// Empties the memory first, so that only the files of these programs stay in it.
await guest.request("shrink", {}, TIMEOUT_MS);
await guest.request("prepare_programs", PREPARED[edition], TIMEOUT_MS);
log("programs prepared");
await save("desktop", { keep_files: true });
await guest.emulator.run();
const preload = await findPreload(guest, edition);
await writeFile(path(editionFile("debian/preload.json", edition)), JSON.stringify(preload) + "\n");
log("preload list written");
await guest.emulator.destroy();

const old = await readFile(manifestPath, "utf8").then(JSON.parse, () => ({ states: {} }));
for (const state of Object.values(old.states)) await rm(path(state.path), { force: true });
// The name changes with the content, so browsers never mix versions. Both share the
// build ID, which tells the service worker that they belong to the same image.
const hash = createHash("sha256");
for (const state of Object.values(states)) hash.update(state);
const build = hash.digest("hex").slice(0, 16);
const manifest = { schema: 2, states: {} };
for (const [mode, state] of Object.entries(states)) {
    const name = `debian/state-${build}-${mode}.bin`;
    await writeFile(path(name), state);
    execFileSync("zstd", ["-q", "-19", "-T0", "--rm", path(name)]);
    const { size } = await stat(path(`${name}.zst`));
    manifest.states[mode] = { path: `${name}.zst`, size };
    log(`${name}.zst: ${(state.length / 1e6).toFixed(0)} MB, ${(size / 1e6).toFixed(1)} MB compressed`);
}
await writeFile(manifestPath, JSON.stringify(manifest) + "\n");
process.exit(0);
