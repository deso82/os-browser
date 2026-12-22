// The only module that touches the v86 API.
import { V86 } from "../../vendor/v86/libv86.mjs";
import { GUEST, kernelCmdline } from "../config.js";

const root = new URL("../../", import.meta.url);
/** @param {string} path */
const asset = path => new URL(path, root).href;

/**
 * @param {object} options
 * @param {number} options.cols
 * @param {number} options.rows
 * @param {(byte: number) => void} options.onOutput
 * @param {(loaded: number, total: number) => void} options.onProgress
 * @param {(message: string) => void} options.onError
 */
export function startGuest({ cols, rows, onOutput, onProgress, onError }) {
    const emulator = new V86({
        wasm_path: asset(GUEST.wasm),
        bios: { url: asset(GUEST.bios) },
        filesystem: { basefs: asset(GUEST.fsIndex), baseurl: asset(GUEST.fsFiles) },
        bzimage_initrd_from_filesystem: true,
        cmdline: kernelCmdline(cols, rows),
        memory_size: GUEST.memoryMB * 1024 * 1024,
        autostart: true,
        disable_speaker: true,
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
        /** @param {string} text */
        send: text => emulator.serial_send_bytes(0, encoder.encode(text)),
    };
}
