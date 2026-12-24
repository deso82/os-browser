// Copy and paste between the device and the guest.
//
// The buttons work everywhere. The usual shortcuts work too: the desktop gets the
// keys from v86, so they are caught here first.

import { released, SCANCODES } from "./typing.js";

/** @typedef {import("../vm/emulator.js").Guest} Guest */

/**
 * @typedef {object} Clipboard
 * @property {() => Promise<string>} copy returns the selected text
 * @property {(text: string) => Promise<void> | void} paste
 */

/**
 * Puts text on the device's clipboard that is still to be fetched. Browsers only allow
 * this during a click or key press, so the promise is handed over at once.
 * @param {Promise<string>} text
 */
async function writeToDevice(text) {
    if (typeof ClipboardItem === "function") {
        const blob = text.then(value => new Blob([value], { type: "text/plain" }));
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
    } else {
        await navigator.clipboard.writeText(await text);
    }
}

/**
 * @param {object} options
 * @param {HTMLElement} options.copyButton
 * @param {HTMLElement} options.pasteButton
 * @param {Clipboard} options.clipboard
 * @param {(text: string) => void} options.notify
 */
export function createClipboardButtons({ copyButton, pasteButton, clipboard, notify }) {
    /** @param {Promise<string>} text @param {boolean} [quiet] whether it is normal that there is nothing */
    async function copy(text, quiet = false) {
        // An empty text would wipe the device's clipboard.
        const found = text.then(value => value || Promise.reject(new Error("Nothing is selected")));
        found.catch(() => {});
        try {
            await writeToDevice(found);
            notify("Copied");
        } catch (error) {
            const empty = await found.then(() => false, () => true);
            if (empty && quiet) return;
            notify(empty ? "Nothing to copy" : "The browser did not allow copying");
            if (!empty) console.warn(error);
        }
    }
    copyButton.addEventListener("click", () => copy(clipboard.copy()));
    pasteButton.addEventListener("click", async () => {
        let text;
        try {
            text = await navigator.clipboard.readText();
        } catch (error) {
            console.warn(error);
            notify("The browser did not allow pasting");
            return;
        }
        if (text) await clipboard.paste(text);
        else notify("Nothing to paste");
    });
    // Keep the focus and the selection. Not "pointerdown": Safari would drop the click of a tap.
    for (const button of [copyButton, pasteButton]) {
        button.addEventListener("mousedown", event => event.preventDefault());
    }
    return { copy };
}

/**
 * @param {import("@xterm/xterm").Terminal} terminal
 * @returns {Clipboard}
 */
export function terminalClipboard(terminal) {
    return {
        // Touch screens cannot select text in the terminal, so without a selection the visible screen is copied.
        copy: async () => terminal.getSelection() || visibleText(terminal),
        paste: text => terminal.paste(text),
    };
}

/** @param {import("@xterm/xterm").Terminal} terminal */
export function visibleText({ buffer: { active }, rows }) {
    let text = "";
    for (let row = active.viewportY; row < active.viewportY + rows; row++) {
        const line = active.getLine(row);
        if (!line) break;
        // A wrapped line continues the one above.
        if (!line.isWrapped && row > active.viewportY) text += "\n";
        const next = active.getLine(row + 1);
        text += line.translateToString(!next?.isWrapped);
    }
    return text.trimEnd();
}

/**
 * Ctrl+C copies if text is selected and interrupts otherwise; Ctrl+V pastes.
 * @param {import("@xterm/xterm").Terminal} terminal
 * @param {(text: Promise<string>) => void} copy
 */
export function handleTerminalKeys(terminal, copy) {
    terminal.attachCustomKeyEventHandler(event => {
        const key = event.key.toLowerCase();
        if (event.type !== "keydown" || !event.ctrlKey || event.altKey || event.metaKey) return true;
        if (key === "c" && (event.shiftKey || terminal.hasSelection())) {
            event.preventDefault();
            if (terminal.hasSelection()) copy(Promise.resolve(terminal.getSelection()));
            terminal.clearSelection();
            return false;
        }
        // Not handled by the terminal, so the browser pastes.
        return key !== "v";
    });
}

/** Time for a program in the guest to react to Ctrl+C. */
const COPY_DELAY_MS = 300;

/**
 * @param {Guest} guest
 */
export function desktopClipboard(guest) {
    /** The text that both sides have had. */
    let shared = "";
    let ctrlHeld = false;
    for (const type of /** @type {const} */ (["keydown", "keyup"])) {
        window.addEventListener(type, event => ctrlHeld = event.ctrlKey, { capture: true });
    }

    /** @param {string[]} selections */
    async function fetch(selections) {
        const path = await guest.request("get_clipboard", { selections });
        if (!path) return "";
        try {
            return new TextDecoder().decode(await guest.readFile(path));
        } finally {
            guest.request("discard", { path }).catch(console.warn);
        }
    }
    return {
        /**
         * What a program has just copied, or nothing if it copied nothing new. In a terminal,
         * Ctrl+C interrupts: that must not replace what the user has copied elsewhere.
         */
        async copied() {
            const text = await fetch(["clipboard"]);
            if (text === shared) return "";
            return shared = text;
        },
        // "primary" is the text that is highlighted now.
        copy: async () => shared = await fetch(["primary", "clipboard"]),
        /** @param {string} text */
        async paste(text) {
            shared = text;
            const path = await guest.writeFile(new TextEncoder().encode(text));
            await guest.request("set_clipboard", { path });
            // Shift+Insert pastes in terminals too, unlike Ctrl+V.
            guest.sendCodes(released(SCANCODES.Ctrl));
            guest.sendCodes(SCANCODES.Shift);
            guest.pressKey(SCANCODES.Insert);
            guest.sendCodes(released(SCANCODES.Shift));
            // For the next shortcut, if the key is still down.
            if (ctrlHeld) guest.sendCodes(SCANCODES.Ctrl);
        },
    };
}

/**
 * Connects the shortcuts of a real keyboard with the desktop. Runs before v86 sees the keys.
 * @param {Guest} guest
 * @param {ReturnType<typeof desktopClipboard>} clipboard
 * @param {(text: Promise<string>, quiet: boolean) => void} copy
 */
export function handleDesktopKeys(guest, clipboard, copy) {
    const active = () => !document.querySelector("dialog[open]");
    const wait = () => new Promise(resolve => setTimeout(resolve, COPY_DELAY_MS));

    window.addEventListener("keydown", event => {
        if (!active() || event.altKey || !(event.ctrlKey || event.metaKey)) return;
        const key = event.key.toLowerCase();
        if (key === "v") {
            // The browser then sends a paste event, which needs no permission.
            event.stopImmediatePropagation();
        } else if ((key === "c" || key === "x") && !event.repeat) {
            if (event.metaKey) {
                // On a Mac, the guest would only see the Windows key.
                event.stopImmediatePropagation();
                event.preventDefault();
                guest.sendCodes(SCANCODES.Ctrl);
                guest.pressKey(SCANCODES[key.toUpperCase()]);
                guest.sendCodes(released(SCANCODES.Ctrl));
            }
            copy(wait().then(() => clipboard.copied()), true);
        }
    }, { capture: true });
    window.addEventListener("keyup", event => {
        if (active() && event.key.toLowerCase() === "v" && (event.ctrlKey || event.metaKey)) event.stopImmediatePropagation();
    }, { capture: true });
    window.addEventListener("paste", event => {
        const text = event.clipboardData?.getData("text/plain");
        if (!active() || !text) return;
        event.preventDefault();
        clipboard.paste(text).catch(console.warn);
    });
}
