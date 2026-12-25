// Finds the files that common programs need, so that the page can fetch them before they
// are used. It runs them in the built system and notes what the emulator reads.
import { readFile, stat } from "node:fs/promises";
import { path } from "./guest.mjs";
import { GUEST } from "../src/config.js";

/** Downloaded in the background by every visitor, so not too much. */
const MAX_BYTES = 50e6;
const SECONDS_PER_PROGRAM = 30;

/** Command line tools, most used first. */
const COMMANDS = ["python3 -c 1", "nano --version", "vi --version", "apt --version", "man --version"];

/** The programs in the desktop menu. */
async function menuPrograms() {
    const menu = await readFile(path("image/overlay/etc/X11/icewm/menu"), "utf8");
    // prog "Name" icon command arguments
    // A program may answer the first signal with a question, hence "-k".
    return [...menu.matchAll(/^prog "[^"]*" \S+ (.+)$/gm)].map(match => match[1].replace(/^osb-open /, ""))
        .map(command => `DISPLAY=:0 timeout -k 3 ${SECONDS_PER_PROGRAM} ${command}`);
}

/**
 * @param {ReturnType<typeof import("./guest.mjs").startNodeGuest>} guest running, with the desktop started
 * @returns {Promise<string[]>} names in GUEST.fsFiles, in the order they are needed
 */
export async function findPreload(guest) {
    /** @type {Set<string>} */
    const read = new Set();
    // Not part of v86's public API; if it changes, this fails below.
    const storage = /** @type {any} */ (guest.emulator).fs9p.storage;
    const original = storage.read.bind(storage);
    storage.read = (/** @type {string} */ name, /** @type {any[]} */ ...rest) => {
        read.add(name);
        return original(name, ...rest);
    };
    for (const command of [...COMMANDS, ...await menuPrograms()]) {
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
