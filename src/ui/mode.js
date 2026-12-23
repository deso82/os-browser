// The choice between the terminal and the desktop.

/** @typedef {import("../vm/manifest.js").Mode} Mode */

const KEY = "os-browser-mode";

/** @param {string | null} text @returns {Mode | null} */
export const parseMode = text => text === "terminal" || text === "desktop" ? text : null;

/** @returns {Mode | null} what the address ("?mode=desktop") or an earlier visit says */
export function knownMode() {
    const asked = parseMode(new URLSearchParams(location.search).get("mode"));
    if (asked) return asked;
    try {
        return parseMode(localStorage.getItem(KEY));
    } catch {
        return null; // No storage allowed.
    }
}

/** @param {Mode} mode */
export function rememberMode(mode) {
    try {
        localStorage.setItem(KEY, mode);
    } catch {
        // Asked again next time.
    }
}

/**
 * Asks which one to start.
 * @param {HTMLDialogElement} dialog
 * @param {Promise<Record<Mode, {size: number}>>} manifest
 * @returns {Promise<Mode>}
 */
export function askMode(dialog, manifest) {
    manifest.then(states => {
        for (const mode of /** @type {Mode[]} */ (["terminal", "desktop"])) {
            const size = dialog.querySelector(`[value="${mode}"] small`);
            // The page and the first files come on top of the snapshot.
            if (size) size.textContent = `Downloads about ${Math.round(states[mode].size / 1e6 + 5)} MB`;
        }
    }).catch(() => {}); // Offline or without snapshots. The choice works anyway.
    return new Promise(resolve => {
        // There is nothing behind the dialog to go back to.
        dialog.addEventListener("cancel", event => event.preventDefault());
        for (const button of Array.from(dialog.querySelectorAll("button"))) {
            button.addEventListener("click", () => {
                const mode = parseMode(button.value);
                if (!mode) return;
                dialog.close();
                rememberMode(mode);
                resolve(mode);
            });
        }
        dialog.showModal();
    });
}
