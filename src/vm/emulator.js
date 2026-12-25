// The only module of the page that touches the v86 API.
import { V86 } from "../../vendor/v86/libv86.mjs";
import { GUEST } from "../config.js";
import { released } from "../ui/typing.js";
import { createControl } from "./control.js";
import { keepRelay } from "./relay.js";

/** @typedef {ReturnType<typeof startGuest>} Guest */

const root = new URL("../../", import.meta.url);
/** @param {string} path */
export const asset = path => new URL(path, root).href;

/**
 * Starts the guest from a snapshot, or boots it if there is none.
 * @param {object} options
 * @param {string} [options.state] path of the snapshot
 * @param {string} [options.relay] a Wisp relay for the network
 * @param {HTMLElement} [options.screen] where to show the desktop; contains a <div> and a <canvas>
 * @param {(byte: number) => void} options.onOutput
 * @param {(loaded: number, total: number) => void} options.onProgress
 * @param {(message: string) => void} options.onError
 */
export function startGuest({ state, relay, screen, onOutput, onProgress, onError }) {
    const files = { baseurl: asset(GUEST.fsFiles) };
    const emulator = new V86({
        wasm_path: asset(GUEST.wasm),
        bios: { url: asset(GUEST.bios) },
        memory_size: GUEST.memoryMB * 1024 * 1024,
        uart1: true,
        autostart: true,
        disable_speaker: true,
        // The card is always there; without a relay it is connected to nothing.
        net_device: { type: GUEST.networkCard, ...relay ? { relay_url: relay } : {} },
        ...screen ? { screen: { container: screen } } : { disable_keyboard: true, disable_mouse: true },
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
    /** @type {ReturnType<typeof keepRelay> | undefined} */
    let connection;
    const onVisible = () => document.visibilityState === "visible" && connection?.resume();
    if (relay) {
        emulator.add_listener("emulator-ready", () => {
            connection = keepRelay(/** @type {any} */ (emulator).network_adapter, relay);
        });
        document.addEventListener("visibilitychange", onVisible);
    }
    /** @type {[number, number] | undefined} */
    let screenSize;
    /** @type {(width: number, height: number) => void} */
    let onScreenSize = () => {};
    emulator.add_listener("screen-set-size", (/** @type {[number, number, number]} */ [width, height, bits]) => {
        if (!bits) return; // Text mode: the size is in characters.
        screenSize = [width, height];
        onScreenSize(width, height);
    });
    /** @param {number[]} codes */
    const sendCodes = codes => void emulator.keyboard_send_scancodes(codes);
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
        /** @param {(width: number, height: number) => void} listener called now and on every change, in pixels */
        onScreenSize(listener) {
            onScreenSize = listener;
            if (screenSize) listener(...screenSize);
        },
        sendCodes,
        /** @param {number[]} code */
        pressKey(code) {
            sendCodes(code);
            sendCodes(released(code));
        },
        /** @param {string} text only characters of a US keyboard arrive */
        typeText: text => void emulator.keyboard_send_text(text),
        /** @param {boolean} enabled whether the desktop gets all key presses on the page */
        setKeyboard: enabled => screen && emulator.keyboard_set_enabled(enabled),
        destroy() {
            document.removeEventListener("visibilitychange", onVisible);
            return emulator.destroy();
        },
    };
}
