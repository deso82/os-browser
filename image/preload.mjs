// Finds the files that common programs need, so that the page can fetch them before they
// are used. It runs them in the built system and notes what the emulator reads.
import { readFile, stat } from "node:fs/promises";
import { path } from "./guest.mjs";
import { GUEST } from "../src/config.js";

/** Downloaded in the background by every visitor, so not too much. */
const MAX_BYTES = 50e6;
const SECONDS_PER_PROGRAM = 30;

/** Command line tools, most used first. */
const COMMANDS = {
    standard: ["python3 -c 1", "nano --version", "vi --version", "apt --version", "man --version"],
    dev: [
        "python3 -c 1", "nano --version", "git --version", "node -p 1", "npm --version", "php -r 1", "ruby -e 1",
        "echo 'int main(){}' | gcc -xc - -o /tmp/a", "cd /tmp && echo 'fn main(){}' > a.rs && rustc a.rs; cd",
    ],
    kids: [],
};

/** The programs in the desktop menu. @param {string} edition */
async function menuPrograms(edition) {
    const menu = await readFile(path(`image/editions/${edition}/etc/X11/icewm/menu`), "utf8")
        .catch(() => readFile(path("image/overlay/etc/X11/icewm/menu"), "utf8"));
    // prog "Name" icon command arguments
    // Games may answer the first signal with "Do you want to quit?", hence "-k".
    // Without osb-open, which would only show the hidden window.
    return [...menu.matchAll(/^prog "[^"]*" \S+ (?:osb-open )?(.+)$/gm)].map(match => match[1])
        .map(command => `DISPLAY=:0 timeout -k 3 ${SECONDS_PER_PROGRAM} ${command}`);
}

/**
 * @param {ReturnType<typeof import("./guest.mjs").startNodeGuest>} guest running, with the desktop started
 * @param {"standard" | "dev" | "kids"} edition
 * @returns {Promise<string[]>} names in GUEST.fsFiles, in the order they are needed
 */
export async function findPreload(guest, edition) {
    // Files already in memory are not read again, but the terminal snapshot does not have them.
    await guest.request("shrink", {}, 20 * 60_000);
    /** @type {Set<string>} */
    const read = new Set();
    // Not part of v86's public API; if it changes, this fails below.
    const storage = /** @type {any} */ (guest.emulator).fs9p.storage;
    const original = storage.read.bind(storage);
    storage.read = (/** @type {string} */ name, /** @type {any[]} */ ...rest) => {
        read.add(name);
        return original(name, ...rest);
    };
    for (const command of [...COMMANDS[edition], ...await menuPrograms(edition)]) {
        await guest.run(`{ ${command}; } >/dev/null 2>&1`);
    }
    storage.read = original;
    if (!read.size) throw new Error("No file was read: cannot tell what to preload");

    const names = [];
    let total = 0;
    for (const name of read) {
        const { size } = await stat(path(GUEST.fsFiles + name));
        if (total + size > MAX_BYTES) continue;
        total += size;
        names.push(name);
    }
    console.log(`preload: ${names.length} of ${read.size} files, ${(total / 1e6).toFixed(1)} MB`);
    return names;
}
