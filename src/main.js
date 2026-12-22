import { PROMPT } from "./config.js";
import { createTerminal } from "./ui/terminal.js";
import { createTouchbar } from "./ui/touchbar.js";
import { setupArgs } from "./vm/control.js";
import { asset, startGuest } from "./vm/emulator.js";
import { loadManifest } from "./vm/manifest.js";

/** @param {string} id */
const element = id => /** @type {HTMLElement} */ (document.getElementById(id));

const WELCOME = "Debian 12 running in your browser. Use sudo for root; no password.\r\nFiles are lost on reload.\r\n";

/** @param {string} text */
function showStatus(text) {
    element("status").textContent = text;
    element("status").hidden = !text;
}

/** @param {number} loaded @param {number} total */
function showProgress(loaded, total) {
    showStatus(total ? `Downloading… ${Math.round(100 * loaded / total)}%` : "Downloading…");
}

// Keep the terminal above the on-screen keyboard (iOS does not resize the page).
const viewport = window.visualViewport;
if (viewport) {
    const resize = () => document.body.style.height = `${viewport.height}px`;
    viewport.addEventListener("resize", resize);
    resize();
}

/** @typedef {ReturnType<typeof startGuest>} Guest */
/** @typedef {ReturnType<typeof createTerminal>} Terminal */

/** @param {Terminal} terminal */
function createWriter(terminal) {
    // xterm.js drops characters whose UTF-8 bytes arrive in separate writes.
    const decoder = new TextDecoder();
    return (/** @type {number} */ byte) => {
        terminal.write(decoder.decode(Uint8Array.of(byte), { stream: true }));
    };
}

/**
 * Restores the snapshot. Rejects if that does not work.
 * @param {Terminal} terminal
 * @returns {Promise<Guest>}
 */
async function restore(terminal) {
    const { state } = await loadManifest(asset);
    /** @type {(error: Error) => void} */
    let fail = () => {};
    const failure = new Promise((_, reject) => fail = reject);
    let running = false;
    const guest = startGuest({
        state,
        onOutput: createWriter(terminal),
        onProgress: (loaded, total) => running || showProgress(loaded, total),
        onError: message => running ? showStatus(message) : fail(new Error(message)),
    });
    try {
        await Promise.race([guest.started, failure]);
        showStatus("Starting Debian…");
        await Promise.race([guest.request("setup", setupArgs(terminal)), failure]);
    } catch (error) {
        await guest.destroy();
        throw error;
    }
    running = true;
    // Setting the size makes the shell print its prompt; replace that line.
    terminal.write("\r\x1b[K" + WELCOME);
    guest.send("\n"); // The prompt in the snapshot was printed long ago.
    return guest;
}

/**
 * Boots Debian from the start. Slow, but needs no snapshot.
 * @param {Terminal} terminal
 * @returns {Promise<Guest>}
 */
function boot(terminal) {
    return new Promise(resolve => {
        const write = createWriter(terminal);
        let output = "";
        let booted = false;
        let failed = false;
        const guest = startGuest({
            onOutput(byte) {
                write(byte);
                if (booted) return;
                if (!output && !failed) showStatus("Starting Debian… this takes a minute or two.");
                output = (output + String.fromCharCode(byte)).slice(-PROMPT.length);
                if (output !== PROMPT) return;
                booted = true;
                guest.request("setup", setupArgs(terminal), 60_000)
                    .catch(error => console.warn(error))
                    .then(() => resolve(guest));
            },
            onProgress: (loaded, total) => output || failed || showProgress(loaded, total),
            onError(message) {
                failed = true;
                showStatus(`${message} Reload to try again.`);
            },
        });
    });
}

async function main() {
    if (typeof WebAssembly !== "object") {
        showStatus("This browser does not support WebAssembly.");
        return;
    }
    const terminal = createTerminal(element("terminal"));
    showStatus("Loading…");

    /** @type {Guest | undefined} */
    let guest;
    // "?boot" skips the snapshot.
    if (!new URLSearchParams(location.search).has("boot")) {
        try {
            guest = await restore(terminal);
        } catch (error) {
            console.warn("Cannot use the snapshot, booting instead.", error);
            terminal.reset();
        }
    }
    const running = guest ?? await boot(terminal);

    const applyCtrl = createTouchbar(element("keys"), terminal, running.send);
    terminal.onData(text => running.send(applyCtrl(text)));
    const resize = () => running.request("resize", { cols: terminal.cols, rows: terminal.rows })
        .catch(error => console.warn(error));
    terminal.onResize(resize);
    resize(); // The size may have changed during the start.
    showStatus("");
}

main();
