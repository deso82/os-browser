// The choice between the terminal and the desktop.

/** @typedef {import("../config.js").Mode} Mode */

const MODE_KEY = "os-browser-mode";

/** @param {string | null | undefined} text @returns {Mode | null} */
export const parseMode = text => text === "terminal" || text === "desktop" ? text : null;

/** What the address ("?mode=desktop") or an earlier visit says. */
export function knownMode() {
    const asked = parseMode(new URLSearchParams(location.search).get("mode"));
    if (asked) return asked;
    try {
        return parseMode(localStorage.getItem(MODE_KEY));
    } catch {
        return null; // No storage allowed.
    }
}

/** @param {Mode} mode */
export function rememberMode(mode) {
    try {
        localStorage.setItem(MODE_KEY, mode);
    } catch {
        // Asked again next time.
    }
}

/**
 * Asks what to start.
 * @param {HTMLDialogElement} dialog
 * @param {Promise<Record<Mode, {size: number}>>} manifest
 * @returns {Promise<Mode>}
 */
export function askMode(dialog, manifest) {
    manifest.then(states => {
        for (const [mode, { size }] of Object.entries(states)) {
            // The page and the first files come on top of the snapshot.
            /** @type {HTMLElement} */ (dialog.querySelector(`[value="${mode}"] small`)).textContent
                = `Downloads about ${Math.round(size / 1e6 + 5)} MB`;
        }
    }).catch(() => {}); // Offline or without snapshots. The choice works anyway.
    return new Promise(resolve => {
        // There is nothing behind the dialog to go back to.
        dialog.addEventListener("cancel", event => event.preventDefault());
        // Chrome closes it anyway when Escape is pressed repeatedly.
        const reopen = () => dialog.showModal();
        dialog.addEventListener("close", reopen);
        for (const button of Array.from(dialog.querySelectorAll("button"))) {
            button.addEventListener("click", () => {
                const mode = parseMode(button.value);
                if (!mode) return;
                dialog.removeEventListener("close", reopen);
                dialog.close();
                rememberMode(mode);
                resolve(mode);
            });
        }
        dialog.showModal();
    });
}
