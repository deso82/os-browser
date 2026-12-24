import { PROMPT } from "./config.js";
import { enableOffline } from "./offline.js";
import { createAutosave } from "./storage/autosave.js";
import { claimSaving, eraseHomes, loadHomes, saveHome } from "./storage/homes.js";
import { createBars } from "./ui/bars.js";
import { createChat } from "./ui/chat.js";
import {
    createClipboardButtons, desktopClipboard, handleDesktopKeys, handleTerminalKeys, terminalClipboard,
} from "./ui/clipboard.js";
import { createFiles } from "./ui/files.js";
import { askChoice, knownChoice, parseChoice, parseEdition, rememberChoice } from "./ui/mode.js";
import { createScreen } from "./ui/screen.js";
import { createTerminal } from "./ui/terminal.js";
import { createTouchbar } from "./ui/touchbar.js";
import { setupArgs } from "./vm/control.js";
import { storedRelay } from "./net/relay.js";
import { createTools, removedTools } from "./ui/tools.js";
import { createNetwork } from "./ui/network.js";
import { preload } from "./vm/preload.js";
import { asset, startGuest } from "./vm/emulator.js";
import { loadManifest } from "./vm/manifest.js";

/** @param {string} id */
const element = id => /** @type {HTMLElement} */ (document.getElementById(id));

const bars = createBars();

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

// Keep the page above the on-screen keyboard. iOS does not resize the page for it, and may scroll it.
const viewport = window.visualViewport;
if (viewport) {
    const fit = () => {
        if (viewport.scale > 1.01) return; // Zoomed in by the user.
        document.body.style.height = `${viewport.height}px`;
        document.body.style.top = `${viewport.offsetTop}px`;
    };
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    fit();
}

/** @typedef {import("./vm/emulator.js").Guest} Guest */
/** @typedef {import("./config.js").Edition} Edition */
/** @typedef {{edition: Edition, relay: string, screen?: HTMLElement}} StartOptions */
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
 * @param {string} state path of the snapshot
 * @param {StartOptions} options
 * @returns {Promise<Guest>}
 */
async function restore(terminal, state, options) {
    /** @type {(error: Error) => void} */
    let fail = () => {};
    const failure = new Promise((_, reject) => fail = reject);
    let running = false;
    const guest = startGuest({
        state,
        ...options,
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
 * @param {StartOptions} options
 * @returns {Promise<Guest>}
 */
function boot(terminal, options) {
    return new Promise(resolve => {
        const write = createWriter(terminal);
        let output = "";
        let booted = false;
        let failed = false;
        const guest = startGuest({
            ...options,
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

/**
 * Brings up the network card and says whether the relay answers.
 * @param {Guest} guest
 * @param {string} relay
 */
async function connectNetwork(guest, relay) {
    if (!relay) return;
    const socket = new WebSocket(relay.replace(/^wisp/, "ws"));
    socket.onopen = () => socket.close();
    socket.onerror = () => notify("The network relay does not answer.");
    try {
        await guest.request("net_up", {}, 90_000);
    } catch (error) {
        console.warn("Cannot start the network.", error);
        notify("The network could not be started.");
    }
}

/** @param {string} text @param {boolean} [problem] */
function showSaveState(text, problem = false) {
    element("save-state").textContent = text;
    element("save-state").classList.toggle("problem", problem);
    if (problem) bars.openTop();
}

/** @type {ReturnType<typeof setTimeout> | undefined} */
let noticeTimer;

/** @param {string} text shown for a moment */
function notify(text) {
    clearTimeout(noticeTimer);
    element("notice").textContent = text;
    element("notice").hidden = false;
    noticeTimer = setTimeout(() => element("notice").hidden = true, 2_500);
}

/** @param {Guest} guest @param {Uint8Array} data */
async function importHome(guest, data) {
    const path = await guest.writeFile(data);
    await guest.request("import_home", { path }, 10 * 60_000);
}

/**
 * Puts the stored home folder into the guest.
 * @param {Guest} guest
 * @param {Edition} edition
 * @returns {Promise<"none" | "restored" | "unreadable">}
 */
async function restoreHome(guest, edition) {
    const homes = await loadHomes(edition);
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
 * @param {Edition} edition
 * @param {string} [token] the state that is already saved
 */
function startSaving(guest, edition, token) {
    let asked = false;
    return createAutosave({
        guest,
        token,
        async store(data) {
            await saveHome(data, edition);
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
    // The chat name, the mode and the relay address, which may be secret.
    for (const key of Object.keys(localStorage)) {
        if (key.startsWith("os-browser-")) localStorage.removeItem(key);
    }
    location.reload();
}

/**
 * Connects the terminal with the guest.
 * @param {Guest} guest
 * @param {Terminal} terminal
 * @param {boolean} fromSnapshot
 * @param {string} early what the user has typed so far
 * @returns {() => void} puts the focus there
 */
function showTerminal(guest, terminal, fromSnapshot, early) {
    // Setting the size made the shell print its prompt; replace that line.
    if (fromSnapshot) terminal.write("\r\x1b[K" + WELCOME);
    guest.send("\n"); // Prints the prompt, with the settings of the restored home folder.
    if (early) guest.send(early);

    const applyCtrl = createTouchbar(element("keys"), terminal, guest.send);
    terminal.onData(text => guest.send(applyCtrl(text)));
    const resize = () => guest.request("resize", { cols: terminal.cols, rows: terminal.rows })
        .catch(error => console.warn(error));
    terminal.onResize(resize);
    resize(); // The size may have changed during the start.
    return () => terminal.focus();
}

/**
 * Shows the desktop.
 * @param {Guest} guest
 * @param {HTMLElement} screen
 * @param {boolean} start false if the snapshot contains the running desktop
 * @returns {Promise<() => void>} puts the focus there
 */
async function showDesktop(guest, screen, start) {
    if (start) {
        showStatus("Starting the desktop…");
        await guest.request("start_desktop", {}, 5 * 60_000);
        guest.sendCodes([0x2a, 0xaa]); // As in image/make-state.mjs.
    }
    element("terminal").hidden = true;
    element("desktop").hidden = false;
    showStatus("");
    const { resize } = createScreen({ guest, screen, area: element("desktop"), bar: element("keys") });
    await resize();
    // The desktop takes the keys from the whole page, as long as no button has the focus.
    const focus = () => /** @type {HTMLElement | null} */ (document.activeElement)?.blur();
    focus();
    return focus;
}

async function main() {
    // Another site could show the page in a frame and trick the user into clicking. GitHub Pages
    // cannot send the header that forbids this.
    if (window.top !== window.self) {
        showStatus("Open OS Browser in its own tab.");
        return;
    }
    if (typeof WebAssembly !== "object") {
        showStatus("This browser does not support WebAssembly.");
        return;
    }
    const terminal = createTerminal(element("terminal"));
    showStatus("Loading…");
    const claim = claimSaving();
    await enableOffline();

    const known = knownChoice();
    const { edition, mode } = known.mode ? { edition: known.edition, mode: known.mode } : await askChoice(
        /** @type {HTMLDialogElement} */ (element("mode")), known.edition, each => loadManifest(asset, each));
    const kids = edition === "kids";
    const screen = mode === "desktop" ? element("screen") : undefined;
    // Children get no way to reach strangers.
    const relay = kids ? "" : storedRelay();
    const options = { edition, relay, screen };

    /** @type {Guest | undefined} */
    let guest;
    // "?boot" skips the snapshot.
    if (!new URLSearchParams(location.search).has("boot")) {
        try {
            if (screen) element("terminal").hidden = true;
            const snapshot = (await loadManifest(asset, edition))[mode];
            if (!snapshot) throw new Error(`No snapshot for ${mode}`);
            guest = await restore(terminal, snapshot.path, options);
        } catch (error) {
            console.warn("Cannot use the snapshot, booting instead.", error);
            element("terminal").hidden = false;
            terminal.reset();
        }
    }
    const running = guest ?? await boot(terminal, options);

    // The prompt may already be there, so keep what is typed until the files are loaded.
    let early = "";
    const typing = terminal.onData(text => {
        // Not the terminal's own answers to programs, nor keys such as arrows.
        if (!text.startsWith("\x1b")) early += text;
    });

    const removed = removedTools(edition);
    if (removed.length) {
        await running.request("remove_tools", { ids: removed }, 60_000)
            .catch(error => console.warn("Cannot remove tools.", error));
    }

    showStatus("Loading your files…");
    /** @type {ReturnType<typeof createAutosave> | undefined} */
    let autosave;
    const maySave = await claim;
    try {
        const home = await restoreHome(running, edition);
        if (home === "none" && !screen) running.request("warm_up").catch(console.warn);
        if (home === "unreadable") {
            // Saving now would replace archives that a later version may still read.
            showSaveState("Your saved files cannot be read, so nothing is saved.", true);
        } else if (maySave) {
            autosave = startSaving(running, edition, await running.request("home_token", {}, 60_000));
        } else {
            showSaveState("Open in another tab, so nothing is saved here.", true);
        }
    } catch (error) {
        console.warn("Cannot load the home folder.", error);
        showSaveState("This browser does not allow storage, so nothing is saved.", true);
    }
    typing.dispose();
    const focus = screen
        ? await showDesktop(running, screen, !guest)
        : showTerminal(running, terminal, !!guest, early);

    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") autosave?.save();
    });
    const files = createFiles({
        guest: running,
        async importBackup(data) {
            await importHome(running, data);
            if (!screen) running.send("\n"); // Loads the new settings.
            if (!maySave) return;
            // Without a token, the imported files are saved at once.
            await autosave?.stop();
            autosave = startSaving(running, edition);
            await autosave.save();
        },
        async erase() {
            await autosave?.stop();
            await eraseEverything();
        },
        async changeEdition() {
            await autosave?.save();
            rememberChoice(null);
            location.replace(location.pathname);
        },
        onClose() {
            running.setKeyboard(true);
            focus();
        },
    });
    const copyButton = /** @type {HTMLButtonElement} */ (element("copy-button"));
    const pasteButton = /** @type {HTMLButtonElement} */ (element("paste-button"));
    const desktop = screen ? desktopClipboard(running) : null;
    const { copy } = createClipboardButtons({
        copyButton, pasteButton, notify, clipboard: desktop ?? terminalClipboard(terminal),
    });
    if (desktop) handleDesktopKeys(running, desktop, copy);
    else handleTerminalKeys(terminal, copy);
    copyButton.disabled = pasteButton.disabled = false;

    const filesButton = /** @type {HTMLButtonElement} */ (element("files-button"));
    filesButton.addEventListener("click", () => {
        running.setKeyboard(false);
        files.open();
    });
    filesButton.disabled = false;

    const restart = async () => {
        await autosave?.save();
        rememberChoice({ edition, mode });
        location.replace(location.pathname);
    };
    // Leaving the page stops this. Programs fetch what is missing themselves.
    preload(edition).catch(() => {});
    running.request("list_tools").then(tools => createTools({ edition, tools, restart })).catch(console.warn);

    const select = /** @type {HTMLSelectElement} */ (element("edition-select"));
    select.value = edition;
    select.addEventListener("change", async () => {
        const next = parseEdition(select.value);
        // The focus must go back, or the keys do not reach Debian.
        select.blur();
        const kept = autosave ? "Your files stay with this edition." : "Nothing in this tab is saved!";
        if (!next || !confirm(`Switching restarts Debian and closes all programs. ${kept}`)) {
            select.value = edition;
            focus();
            return;
        }
        select.disabled = true;
        await autosave?.save();
        rememberChoice({ edition: next, mode: parseChoice(next, mode).mode ?? mode });
        location.replace(location.pathname);
    });
    select.disabled = false;

    if (kids) {
        // Erasing would also delete the files of the other editions.
        for (const id of ["chat-button", "network-button", "erase"]) element(id).hidden = true;
        showStatus("");
        return;
    }

    createChat({
        saveToDebian: async (name, data) => {
            const path = await running.writeFile(data);
            return running.request("receive", { path, folder: "", name });
        },
        onOpen: () => running.setKeyboard(false),
        onClose: () => {
            running.setKeyboard(true);
            focus();
        },
    });
    /** @type {HTMLButtonElement} */ (element("chat-button")).disabled = false;

    createNetwork({
        onOpen: () => running.setKeyboard(false),
        onClose: () => {
            running.setKeyboard(true);
            focus();
        },
        restart,
    });
    connectNetwork(running, relay);

    const modeButton = /** @type {HTMLButtonElement} */ (element("mode-button"));
    modeButton.textContent = screen ? "Terminal" : "Desktop";
    modeButton.addEventListener("click", async () => {
        const kept = autosave ? "Your home folder is kept." : "Nothing in this tab is saved!";
        if (!confirm(`Switching restarts Debian and closes all programs. ${kept}`)) {
            // Or the keys do not reach Debian.
            modeButton.blur();
            focus();
            return;
        }
        modeButton.disabled = true;
        await autosave?.save();
        rememberChoice({ edition, mode: screen ? "terminal" : "desktop" });
        location.replace(location.pathname);
    });
    modeButton.hidden = false;
    modeButton.disabled = false;
    showStatus("");
}

main();
