import { KEYS, cursorKey, withCtrl } from "./keys.js";

/**
 * Fills the key bar. CSS shows it on touch screens only.
 * @param {HTMLElement} bar
 * @param {import("@xterm/xterm").Terminal} terminal
 * @param {(text: string) => void} send
 * @returns {(text: string) => string} applies a held Ctrl key to typed text
 */
export function createTouchbar(bar, terminal, send) {
    let held = false;
    /** @type {HTMLButtonElement | undefined} */
    let ctrlButton;
    /** @param {boolean} value */
    const hold = value => {
        held = value;
        ctrlButton?.setAttribute("aria-pressed", String(value));
    };

    for (const key of KEYS) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = key.label;
        if (key.name) button.setAttribute("aria-label", key.name);
        if (key.ctrl) ctrlButton = button;
        // Keep the focus in the terminal, or the on-screen keyboard closes.
        button.addEventListener("pointerdown", event => event.preventDefault());
        button.addEventListener("click", () => {
            if (key.ctrl) hold(!held);
            else send(key.cursor ? cursorKey(key.cursor, terminal.modes.applicationCursorKeysMode) : key.text ?? "");
        });
        bar.append(button);
    }
    hold(false);

    return text => {
        if (!held) return text;
        hold(false);
        return withCtrl(text);
    };
}
