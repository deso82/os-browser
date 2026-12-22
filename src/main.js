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
    let booted = false;
    let failed = false;
    showStatus("Loading…");

    const guest = startGuest({
        cols: terminal.cols,
        rows: terminal.rows,
        onOutput(byte) {
            if (!booted) {
                booted = true;
                if (!failed) showStatus("");
            }
            terminal.write(Uint8Array.of(byte));
        },
        onProgress(loaded, total) {
            if (!booted && !failed) {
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
