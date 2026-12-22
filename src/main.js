import { PROMPT } from "./config.js";
import { startGuest } from "./vm/emulator.js";
import { createTerminal } from "./ui/terminal.js";

const status = /** @type {HTMLElement} */ (document.getElementById("status"));
const container = /** @type {HTMLElement} */ (document.getElementById("terminal"));

/** @param {string} text */
function showStatus(text) {
    status.textContent = text;
    status.hidden = !text;
}

// Keep the terminal above the on-screen keyboard (iOS does not resize the page).
const viewport = window.visualViewport;
if (viewport) {
    const resize = () => document.body.style.height = `${viewport.height}px`;
    viewport.addEventListener("resize", resize);
    resize();
}

function main() {
    if (typeof WebAssembly !== "object") {
        showStatus("This browser does not support WebAssembly.");
        return;
    }
    const terminal = createTerminal(container);
    // xterm.js drops characters whose UTF-8 bytes arrive in separate writes.
    const decoder = new TextDecoder();
    let output = "";
    let booted = false;
    let failed = false;
    showStatus("Loading…");

    const guest = startGuest({
        cols: terminal.cols,
        rows: terminal.rows,
        onOutput(byte) {
            terminal.write(decoder.decode(Uint8Array.of(byte), { stream: true }));
            if (booted) return;
            if (!output && !failed) showStatus("Starting Debian… this takes a minute or two.");
            output = (output + String.fromCharCode(byte)).slice(-PROMPT.length);
            if (output === PROMPT) {
                booted = true;
                if (!failed) showStatus("");
            }
        },
        onProgress(loaded, total) {
            if (!output && !failed) {
                showStatus(total ? `Downloading… ${Math.round(100 * loaded / total)}%` : "Downloading…");
            }
        },
        onError(message) {
            failed = true;
            showStatus(`${message} Reload to try again.`);
        },
    });
    terminal.onData(guest.send);
}

main();
