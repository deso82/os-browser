// Runs the built image in Node, for make-state.mjs and the image tests.
import { fileURLToPath } from "node:url";
import { editionFile, GUEST } from "../src/config.js";
import { createControl } from "../src/vm/control.js";
import { V86 } from "../vendor/v86/libv86.mjs";

/** @param {string} name */
export const path = name => fileURLToPath(new URL(`../${name}`, import.meta.url));

/**
 * @param {string} [state] path of a snapshot; without one, Debian is booted
 * @param {import("../src/config.js").Edition} [edition]
 */
export function startNodeGuest(state, edition = "standard") {
    const files = { baseurl: path(GUEST.fsFiles) };
    const emulator = new V86({
        wasm_path: path(GUEST.wasm),
        bios: { url: path(GUEST.bios) },
        memory_size: GUEST.memoryMB * 1024 * 1024,
        uart1: true,
        autostart: true,
        disable_speaker: true,
        net_device: { type: GUEST.networkCard },
        ...state ? {
            initial_state: { url: path(state) },
            filesystem: files,
        } : {
            cmdline: GUEST.cmdline,
            filesystem: { ...files, basefs: path(editionFile(GUEST.fsIndex, edition)) },
            bzimage_initrd_from_filesystem: true,
        },
    });

    let output = "";
    let changed = () => {};
    emulator.add_listener("serial0-output-byte", byte => {
        output += String.fromCharCode(byte);
        changed();
    });
    /** Resolves when the text has been printed. */
    const waitFor = text => new Promise(resolve => {
        changed = () => output.includes(text) && resolve(undefined);
        changed();
    });
    let count = 0;

    return {
        emulator,
        started: new Promise(resolve => emulator.add_listener("emulator-started", resolve)),
        request: createControl(emulator),
        waitFor,
        output: () => output,
        /** Types a command and returns what it printed. */
        async run(command) {
            const id = ++count;
            output = "";
            // The quotes keep the markers out of the echoed command line.
            emulator.serial0_send(`echo "BEG""IN${id}"; ${command}; echo "EN""D${id}=$?"\n`);
            await waitFor(`END${id}=`);
            return output.split(`BEGIN${id}\r\n`)[1].split(`END${id}=`)[0].replaceAll("\r", "").trim();
        },
    };
}
