// Boots the image once and saves the running machine: debian/state-<hash>.bin.zst
// and debian/manifest.json. Run after build.sh. Needs: zstd
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { PROMPT } from "../src/config.js";
import { path, startNodeGuest } from "./guest.mjs";

const TIMEOUT_MS = 10 * 60_000;
const start = Date.now();
const log = text => console.log(`${Math.round((Date.now() - start) / 1000)} s: ${text}`);

const guest = startNodeGuest();
setTimeout(() => {
    console.error(`No snapshot after ${TIMEOUT_MS / 60_000} minutes. Console:\n${guest.output()}`);
    process.exit(1);
}, TIMEOUT_MS).unref();

await guest.waitFor(PROMPT);
log("booted");
await guest.request("shrink", {}, TIMEOUT_MS);
log("memory cleared");
await guest.emulator.stop();
const state = new Uint8Array(await guest.emulator.save_state());
await guest.emulator.destroy();

for (const name of await readdir(path("debian"))) {
    if (name.startsWith("state")) await rm(path(`debian/${name}`));
}
await writeFile(path("debian/state.bin"), state);
execFileSync("zstd", ["-q", "-19", "-T0", "--rm", path("debian/state.bin")]);
// The name changes with the content, so browsers never mix versions.
const hash = createHash("sha256").update(state).digest("hex").slice(0, 16);
const name = `debian/state-${hash}.bin.zst`;
await rename(path("debian/state.bin.zst"), path(name));
await writeFile(path("debian/manifest.json"), JSON.stringify({ schema: 1, state: name }) + "\n");
const size = (await stat(path(name))).size;
log(`${name}: ${(state.length / 1e6).toFixed(0)} MB, ${(size / 1e6).toFixed(1)} MB compressed`);
process.exit(0);
