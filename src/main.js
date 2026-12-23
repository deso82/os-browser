import { PROMPT } from "./config.js";
import { enableOffline } from "./offline.js";
import { createAutosave } from "./storage/autosave.js";
import { claimSaving, eraseHomes, loadHomes, saveHome } from "./storage/homes.js";
import { createFiles } from "./ui/files.js";
import { createTerminal } from "./ui/terminal.js";
import { createTouchbar } from "./ui/touchbar.js";
import { setupArgs } from "./vm/control.js";
import { asset, startGuest } from "./vm/emulator.js";
import { loadManifest } from "./vm/manifest.js";

/** @param {string} id */
const element = id => /** @type {HTMLElement} */ (document.getElementById(id));

const WELCOME = "Debian 12 running in your browser. Use sudo for root; no password.\r\n"
    + "Your home folder is kept in this browser. Everything else is lost on reload.\r\n";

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

/** @typedef {import("./vm/emulator.js").Guest} Guest */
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

/** @param {string} text @param {boolean} [problem] */
function showSaveState(text, problem = false) {
    element("save-state").textContent = text;
    element("save-state").classList.toggle("problem", problem);
}

/** @param {Guest} guest @param {Uint8Array} data */
async function importHome(guest, data) {
    const path = await guest.writeFile(data);
    await guest.request("import_home", { path }, 10 * 60_000);
}

/**
 * Puts the stored home folder into the guest.
 * @param {Guest} guest
 * @returns {Promise<"none" | "restored" | "unreadable">}
 */
async function restoreHome(guest) {
    const homes = await loadHomes();
    for (const { data } of homes) {
        try {
            await importHome(guest, new Uint8Array(data));
            return "restored";
        } catch (error) {
            console.warn("Cannot use a stored home folder.", error);
        }
    }
    return homes.length ? "unreadable" : "none";
}

/**
 * Keeps the home folder saved from now on.
 * @param {Guest} guest
 * @param {string} [token] the state that is already saved
 */
function startSaving(guest, token) {
    let asked = false;
    return createAutosave({
        guest,
        token,
        async store(data) {
            await saveHome(data);
            if (asked) return;
            asked = true;
            // Not awaited: Firefox asks the user.
            navigator.storage?.persist?.().catch(console.warn);
        },
        onResult(error) {
            if (error) {
                console.warn("Cannot save the home folder.", error);
                showSaveState("Not saved! Export a backup under Files.", true);
            } else {
                showSaveState(`Saved ${new Date().toLocaleTimeString([], { timeStyle: "short" })}`);
            }
        },
    });
}

async function eraseEverything() {
    await eraseHomes();
    for (const name of await caches.keys()) {
        if (name.startsWith("os-browser-")) await caches.delete(name);
    }
    location.reload();
}

async function main() {
    if (typeof WebAssembly !== "object") {
        showStatus("This browser does not support WebAssembly.");
        return;
    }
    const terminal = createTerminal(element("terminal"));
    showStatus("Loading…");
    const claim = claimSaving();
    await enableOffline();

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

    showStatus("Loading your files…");
    /** @type {ReturnType<typeof createAutosave> | undefined} */
    let autosave;
    const maySave = await claim;
    try {
        const home = await restoreHome(running);
        if (home === "none") running.request("warm_up").catch(console.warn);
        if (home === "unreadable") {
            // Saving now would replace archives that a later version may still read.
            showSaveState("Your saved files cannot be read, so nothing is saved.", true);
        } else if (maySave) {
            autosave = startSaving(running, await running.request("home_token", {}, 60_000));
        } else {
            showSaveState("Open in another tab, so nothing is saved here.", true);
        }
    } catch (error) {
        console.warn("Cannot load the home folder.", error);
        showSaveState("This browser does not allow storage, so nothing is saved.", true);
    }
    // Setting the size made the shell print its prompt; replace that line.
    if (guest) terminal.write("\r\x1b[K" + WELCOME);
    running.send("\n"); // Prints the prompt, with the settings of the restored home folder.

    const applyCtrl = createTouchbar(element("keys"), terminal, running.send);
    terminal.onData(text => running.send(applyCtrl(text)));
    const resize = () => running.request("resize", { cols: terminal.cols, rows: terminal.rows })
        .catch(error => console.warn(error));
    terminal.onResize(resize);
    resize(); // The size may have changed during the start.

    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") autosave?.save();
    });
    const files = createFiles({
        guest: running,
        async importBackup(data) {
            await importHome(running, data);
            running.send("\n");
            if (!maySave) return;
            // Without a token, the imported files are saved at once.
            await autosave?.stop();
            autosave = startSaving(running);
            await autosave.save();
        },
        async erase() {
            await autosave?.stop();
            await eraseEverything();
        },
        onClose: () => terminal.focus(),
    });
    const button = /** @type {HTMLButtonElement} */ (element("files-button"));
    button.addEventListener("click", files.open);
    button.disabled = false;
    showStatus("");
}

main();
