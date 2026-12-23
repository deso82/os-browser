// The only module of the page that touches the v86 API.
import { V86 } from "../../vendor/v86/libv86.mjs";
import { GUEST } from "../config.js";
import { createControl } from "./control.js";

/** @typedef {ReturnType<typeof startGuest>} Guest */

const root = new URL("../../", import.meta.url);
/** @param {string} path */
export const asset = path => new URL(path, root).href;

/**
 * Starts the guest from a snapshot, or boots it if there is none.
 * @param {object} options
 * @param {string} [options.state] path of the snapshot
 * @param {(byte: number) => void} options.onOutput
 * @param {(loaded: number, total: number) => void} options.onProgress
 * @param {(message: string) => void} options.onError
 */
export function startGuest({ state, onOutput, onProgress, onError }) {
    const files = { baseurl: asset(GUEST.fsFiles) };
    const emulator = new V86({
        wasm_path: asset(GUEST.wasm),
        bios: { url: asset(GUEST.bios) },
        memory_size: GUEST.memoryMB * 1024 * 1024,
        uart1: true,
        autostart: true,
        disable_speaker: true,
        ...state ? {
            initial_state: { url: asset(state) },
            filesystem: files,
        } : {
            cmdline: GUEST.cmdline,
            filesystem: { ...files, basefs: asset(GUEST.fsIndex) },
            bzimage_initrd_from_filesystem: true,
        },
    });
    emulator.add_listener("serial0-output-byte", onOutput);
    emulator.add_listener("download-progress", (/** @type {{loaded: number, total: number}} */ e) => {
        onProgress(e.loaded, e.total);
    });
    emulator.add_listener("download-error", (/** @type {{file_name: string}} */ e) => {
        onError(`Could not download ${e.file_name}.`);
    });
    const encoder = new TextEncoder();
    return {
        /** Resolves when the processor runs. */
        started: /** @type {Promise<void>} */ (new Promise(resolve => {
            emulator.add_listener("emulator-started", () => resolve());
        })),
        /** @param {string} text */
        send: text => emulator.serial_send_bytes(0, encoder.encode(text)),
        request: createControl(emulator),
        /** @param {string} path a file the guest has synced */
        readFile: async path => (await emulator.read_file(path)).slice(),
        /**
         * Passes data to the guest as a new file in the exchange folder.
         * @param {Uint8Array} data
         * @returns {Promise<string>} the path
         */
        async writeFile(data) {
            const path = `/var/lib/os-browser/import-${crypto.randomUUID()}`;
            await emulator.create_file(path, data);
            return path;
        },
        destroy: () => emulator.destroy(),
    };
}
